import Recharge from "../models/Recharge.js";
import User from "../models/User.js";
import { refundRechargePayment } from "./rechargeWalletService.js";
import {
  grantRechargeCoinBonus,
  payRechargeCommissions,
} from "./rechargePayoutService.js";
import { sendMobileRechargeReceipt } from "./emailReceiptService.js";

/**
 * The only code allowed to set a recharge's final status.
 *
 * Each change is a single conditional update ("only if the recharge is still
 * open"), so when several requests or pollers race on the same recharge,
 * exactly one wins. Only the winner pays out or refunds. A final status
 * (success / failed / refunded / cancelled) is never changed back.
 *
 * Never set recharge.status in memory and call save() for these transitions.
 */

export const OPEN_RECHARGE_STATUSES = ["pending", "payment_success", "processing"];
const OPEN_SET = new Set(OPEN_RECHARGE_STATUSES);

export const isRechargeOpen = (recharge) =>
  OPEN_SET.has(String(recharge?.status || "").toLowerCase());

// ---------------------------------------------------------------------------
// Provider status classification
// ---------------------------------------------------------------------------

const SUCCESS_WORDS = new Set(["success", "successful", "successfully", "succeeded", "succeed"]);
const FAILED_WORDS = new Set([
  "failure", "failed", "fail", "unsuccessful", "refunded", "refund", "reversed",
  "reversal", "rejected", "reject", "cancelled", "canceled", "declined",
]);
// Only for the reply to the recharge request itself: the provider refused it.
const INITIAL_REJECT_WORDS = new Set([
  "error", "invalid", "insufficient", "denied", "unauthorized", "unauthorised",
  "blocked", "missing",
]);
const PENDING_WORDS = new Set([
  "pending", "inprocess", "processing", "process", "inprogress", "progress",
  "accepted", "submitted", "queued", "initiated",
]);
const NEGATIONS = new Set(["not", "no", "unsuccessful", "unable", "never"]);

// A status check answering "Failure" with one of these means the provider
// can't find the order. Soon after sending, the order may just not be
// registered yet, so it stays "unknown" (no refund). After the grace period
// it is treated as a real failure, so the money isn't held forever.
const LOOKUP_MISS_PATTERN =
  /((order|transaction|txn|record|records|data)\s*(id\s*)?(is\s*)?not\s*found|no\s*(such\s*)?(record|records|order|transaction|txn|data)\s*found|no\s*such\s*(order|transaction|txn|record)|invalid\s*(order|txn|transaction)\s*id\b|(order|transaction|txn)\s*(id\s*)?(does\s*not|doesn'?t)\s*exist|unknown\s*(order|txn|transaction)\s*(id\b)?)/i;
const LOOKUP_MISS_GRACE_MS = parseInt(
  process.env.RECHARGE_NOT_FOUND_GRACE_MS || String(30 * 60 * 1000),
  10
);

// Clear refusals of the recharge request itself, for replies with no status
// word and no transaction id (e.g. a plain-text "Low Balance"). The
// recharge was not done.
const INITIAL_REFUSAL_PATTERN =
  /(low\s*balance|insufficient\s*balance|parameter\s*missing|missing\s*parameter|minimum\s*(recharge\s*)?amount|invalid\s*amount|invalid\s*(operator|number|mobile|circle)|operator\s*(down|not\s*available|inactive)|invalid\s*ip|ip\s*not\s*allowed|ip\s*whitelist|not\s*whitelisted)/i;

// In a status check, these describe OUR status query being refused (bad
// login, IP not whitelisted, malformed request), not the order. Such a reply
// says nothing about whether the recharge happened, so it never refunds.
// Kept to login/API/IP wording on purpose: operator-side reasons like
// "Operator authentication failed" are real order failures.
const STATUS_QUERY_REFUSAL_PATTERN =
  /(invalid\s*ip|ip\s*(address\s*)?not\s*(allowed|whitelisted|authori[sz]ed)|ip\s*whitelist|not\s*whitelisted|parameter\s*missing|missing\s*parameter|invalid\s*(login|username|user\s*name|user\s*id|password|credentials?|api\s*key|apikey)|wrong\s*(password|credentials?|username)|(login|api|user|account)\s*authentication\s*failed|authentication\s*failed\s*for\s*(user|api|login)|\bunauthori[sz]ed\b|access\s*denied\s*for\s*(user|ip|api))/i;

const EXPLICIT_REFUND_WORDS = new Set(["refunded", "refund", "reversed", "reversal"]);

// A refused query can't know the order, so it won't return the provider's
// transaction id. (Our order id doesn't count: we send it in the query, so a
// refusal may simply echo it back.)
const echoesOrder = (payload) =>
  Boolean(
    payload?.txid || payload?.txnid || payload?.transactionId || payload?.transaction_id
  );

const isStatusQueryRefusal = (payload, details) => {
  if (echoesOrder(payload)) return false;
  const words = extractProviderStatusText(payload).toLowerCase().split(/[^a-z]+/);
  if (words.some((w) => EXPLICIT_REFUND_WORDS.has(w))) return false;
  return STATUS_QUERY_REFUSAL_PATTERN.test(details);
};

const hasProviderTxnId = (payload) =>
  Boolean(payload?.txid || payload?.txnid || payload?.transactionId || payload?.transaction_id);

// Plain-text body (the parser copies it into status/message/raw), or a JSON
// reply with no status field at all.
const isBareReply = (payload) => {
  if (!payload || typeof payload !== "object" || hasProviderTxnId(payload)) return false;
  const statusText = extractProviderStatusText(payload);
  const plainText = typeof payload.raw === "string" && statusText === payload.raw.trim();
  return plainText || !statusText;
};

const providerDetailText = (payload) => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return "";
  return [
    payload.opid, payload.opId, payload.message, payload.Message, payload.msg,
    payload.error, payload.remark, payload.remarks, extractProviderStatusText(payload),
  ]
    .filter((v) => v !== undefined && v !== null && v !== "")
    .map(String)
    .join(" ");
};

/** Reads only real status fields. Free-text `message` is never used. */
export const extractProviderStatusText = (payload) => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return "";
  const value = [payload.status, payload.Status, payload.STATUS].find(
    (v) => v !== undefined && v !== null && String(v).trim() !== ""
  );
  return value === undefined ? "" : String(value).trim();
};

/**
 * Turns a parsed provider reply into one of:
 *   "success" | "failed" | "pending" | "unknown"
 *
 * - Only an explicit success word counts as success ("Unsuccessful",
 *   "not successful" do not).
 * - Only an explicit failure word counts as failed.
 * - Anything else, including an empty or unreadable reply, is "unknown":
 *   no payout and no refund until the provider gives a clear answer.
 *
 * - A reply mixing signals ("Success ... refund", "Failure pending") is
 *   "unknown", never a payout or a refund.
 *
 * phase "initial" (reply to the recharge request itself) also treats words
 * like "error", "invalid", "insufficient" as failed: the provider refused the
 * request, so the recharge was not done. For status checks they stay "unknown".
 */
export const classifyProviderStatus = (
  payload,
  { phase = "status", ageMs } = {}
) => {
  const result = classifyStatusWords(payload, phase);
  const details = providerDetailText(payload);

  if (phase === "status" && (result === "failed" || result === "unknown")) {
    // Our status query was refused: no information about the order.
    if (isStatusQueryRefusal(payload, details)) return "unknown";

    // "Order not found", with or without a failure word: hold while the
    // order may still be registering, then treat it as failed so the money
    // isn't held forever. Unknown age counts as recent.
    if (LOOKUP_MISS_PATTERN.test(details)) {
      const recent = !(Number(ageMs) >= LOOKUP_MISS_GRACE_MS);
      return recent ? "unknown" : "failed";
    }
  }
  if (
    result === "unknown" &&
    phase === "initial" &&
    isBareReply(payload) &&
    INITIAL_REFUSAL_PATTERN.test(details)
  ) {
    return "failed";
  }
  return result;
};

const classifyStatusWords = (payload, phase) => {
  const text = extractProviderStatusText(payload).toLowerCase();
  if (!text) return "unknown";

  const words = text.split(/[^a-z]+/).filter(Boolean);
  const has = (set) => words.some((w) => set.has(w));
  const negated = has(NEGATIONS);
  const successWord = has(SUCCESS_WORDS);
  const plainSuccess = successWord && !negated;
  const failedWord = has(FAILED_WORDS) || (negated && successWord);
  const pendingWord = has(PENDING_WORDS);

  if (plainSuccess && !failedWord && !pendingWord) return "success";
  if (failedWord && !pendingWord && !plainSuccess) return "failed";
  if (pendingWord && !failedWord) return "pending";
  if (phase === "initial" && has(INITIAL_REJECT_WORDS) && !successWord && !pendingWord) {
    return "failed";
  }
  return "unknown";
};

// ---------------------------------------------------------------------------
// Transitions
// ---------------------------------------------------------------------------

const finiteNonNegative = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

const providerFields = (details = {}) => {
  const set = {};
  if (details.providerResponse !== undefined) {
    set.aiTopUpResponse = details.providerResponse;
    set.providerResponse = details.providerResponse;
  }
  if (details.transactionId) set.aiTopUpTransactionId = String(details.transactionId);
  const commission = finiteNonNegative(details.providerCommission);
  if (commission !== undefined) set.providerCommission = commission;
  const balance = finiteNonNegative(details.providerBalance);
  if (balance !== undefined) set.providerBalance = balance;
  return set;
};

const claim = (rechargeId, set) =>
  Recharge.findOneAndUpdate(
    { _id: rechargeId, status: { $in: OPEN_RECHARGE_STATUSES } },
    { $set: set },
    { new: true }
  );

// Records that the payout or refund is fully done, so the reconcile job
// stops retrying it.
const markSettled = (rechargeId) =>
  Recharge.updateOne({ _id: rechargeId, settledAt: null }, { $set: { settledAt: new Date() } });

/**
 * Pays everything owed for a successful recharge: commissions, coin bonus,
 * receipt email. Safe to call again (e.g. by a retry job): each part applies
 * at most once. Errors are logged, not thrown; the flags stay false so a
 * later retry can finish the job. Sets settledAt once commissions and coin
 * bonus are both done (the receipt doesn't count).
 */
export const settleSuccessfulRecharge = async (recharge) => {
  if (!recharge || recharge.status !== "success") return;
  const id = recharge._id;
  let commissionsDone = false;
  let bonusDone = false;

  try {
    await payRechargeCommissions(recharge);
    await Recharge.updateOne({ _id: id }, { $set: { commissionDistributed: true } });
    commissionsDone = true;
  } catch (error) {
    console.error(`[Recharge][Settle] Commission payout failed for ${id}:`, error.message);
  }

  try {
    const { coins } = await grantRechargeCoinBonus(recharge);
    await Recharge.updateOne(
      { _id: id },
      { $set: { rechargeBonusGranted: true, rechargeBonusCoins: coins || 0 } }
    );
    bonusDone = true;
  } catch (error) {
    console.error(`[Recharge][Settle] Coin bonus failed for ${id}:`, error.message);
  }

  if (commissionsDone && bonusDone) {
    await markSettled(id).catch((error) => {
      console.error(`[Recharge][Settle] Could not mark ${id} settled:`, error.message);
    });
  }

  // Claim the receipt first so racing settlers send it once.
  const receiptClaim = await Recharge.findOneAndUpdate(
    { _id: id, receiptSentAt: null },
    { $set: { receiptSentAt: new Date() } },
    { new: true }
  ).catch((error) => {
    console.error(`[Recharge][Settle] Receipt claim failed for ${id}:`, error.message);
    return null;
  });
  if (receiptClaim) {
    try {
      const user = await User.findOne({ userId: receiptClaim.userId });
      if (user?.email) {
        await sendMobileRechargeReceipt(receiptClaim.toObject(), {
          userId: user.userId,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          mobile: user.mobile,
        });
      }
    } catch (error) {
      console.error(`[Recharge][Settle] Receipt email failed for ${id}:`, error.message);
    }
  }
};

/**
 * Marks the recharge successful, if it is still open, and pays out once.
 *
 * details: { providerResponse, transactionId, providerCommission,
 *            providerBalance, completedAt, source }
 *
 * Returns { won, recharge }. won=false means another request already
 * finished this recharge; recharge is then its current state (or null).
 */
export const finalizeRechargeSuccess = async (rechargeId, details = {}) => {
  const recharge = await claim(rechargeId, {
    status: "success",
    rechargeCompletedAt: details.completedAt || new Date(),
    failureReason: "",
    settlementStartedAt: new Date(),
    ...providerFields(details),
  });

  if (!recharge) {
    return { won: false, recharge: await Recharge.findById(rechargeId) };
  }

  console.log(
    `[Recharge][Success] ${details.source || "provider"}: ${recharge.mobileNumber} ₹${recharge.amount} (${recharge._id})`
  );
  await settleSuccessfulRecharge(recharge);
  return { won: true, recharge: await Recharge.findById(rechargeId) };
};

/**
 * Refunds a failed wallet recharge. Safe to call again: the refund applies
 * at most once. Returns true when the money is back (now or earlier).
 * Sets settledAt when the refund call succeeds (refunded now, never
 * debited, or already refunded) and for non-wallet recharges.
 */
export const settleFailedRecharge = async (recharge, description) => {
  if (!recharge) return false;
  if (recharge.paymentMethod !== "wallet") {
    await markSettled(recharge._id).catch((error) => {
      console.error(`[Recharge][Refund] Could not mark ${recharge._id} settled:`, error.message);
    });
    return false;
  }
  try {
    const wallet = await refundRechargePayment({
      userId: recharge.userId,
      rechargeId: recharge._id,
      description:
        description ||
        `Refund for failed recharge ${recharge.mobileNumber} (${recharge.operator})`,
    });
    if (wallet) {
      const now = new Date();
      await Recharge.updateOne(
        { _id: recharge._id },
        {
          $set: {
            refundedAt: now,
            refundTransactionId: `RECHARGE_WALLET_REFUND_${recharge._id}`,
            settledAt: now,
          },
        }
      );
      console.log(`[Recharge][Refund] Refunded ${recharge._id} to ${recharge.userId}`);
    } else {
      await markSettled(recharge._id);
    }
    return Boolean(wallet);
  } catch (error) {
    console.error(`[Recharge][Refund] Refund failed for ${recharge._id}:`, error.message);
    return false;
  }
};

/**
 * Marks the recharge failed, if it is still open, and refunds once.
 *
 * Only call this when the recharge definitely did NOT happen: an explicit
 * failure from the provider, or an error before the request was sent.
 * If the outcome is unclear, call markRechargeProcessing instead.
 *
 * Returns { won, recharge, refunded }.
 */
export const finalizeRechargeFailure = async (rechargeId, reason, details = {}) => {
  const recharge = await claim(rechargeId, {
    status: "failed",
    failureReason: reason || "Recharge failed",
    rechargeCompletedAt: new Date(),
    settlementStartedAt: new Date(),
    ...providerFields(details),
  });

  if (!recharge) {
    return { won: false, refunded: false, recharge: await Recharge.findById(rechargeId) };
  }

  console.log(
    `[Recharge][Failed] ${details.source || "provider"}: ${recharge.mobileNumber} ₹${recharge.amount} - ${reason}`
  );
  const refunded = await settleFailedRecharge(recharge, details.refundDescription);
  return { won: true, refunded, recharge: await Recharge.findById(rechargeId) };
};

/**
 * Records that the recharge is still in progress (provider said pending, or
 * the answer was unclear). Never touches a recharge that is already final.
 * Returns true if the recharge is still open.
 */
export const markRechargeProcessing = async (rechargeId, details = {}) => {
  const set = { status: "processing", ...providerFields(details) };
  if (details.extraSet) Object.assign(set, details.extraSet);
  const result = await Recharge.updateOne(
    { _id: rechargeId, status: { $in: OPEN_RECHARGE_STATUSES } },
    { $set: set }
  );
  return result.matchedCount > 0;
};
