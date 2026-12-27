// Razorpay purpose handler: Smart Wallet top-up ("wallet_topup").
//
// Mirrors the credit part of walletTopUpController.approveWalletTopUp, except
// that the WalletTopUp record is created here, AFTER Razorpay captured the
// money, and it is created already "approved" (approvedBy "razorpay"). It is
// never created as "pending", so it never appears in the admin's manual
// approval queue.
//
// prepareOrder: the amount the user typed is the one client amount we accept.
//   It must be a finite number, is rounded to paise and must be within
//   settings.topUpMinInr..topUpMaxInr. Writes nothing.
//
// fulfill, in order:
//   1. The user must still exist, else needs_review (refund).
//   2. Upsert WalletTopUp with _id = record.domainId ($setOnInsert only).
//      Re-entry: finds the record from the earlier attempt and changes nothing.
//      The record must match this payment (user, amount, payment id, approved),
//      else needs_review.
//   3. creditRechargeWallet deduped on transactions.topUpId = topUp._id (checked
//      inside the same atomic update). Re-entry: the credit is already there,
//      so nothing is added (applied: false).
//   4. Receipt email only when THIS call applied the credit and the
//      "receiptSent" step is not set. Errors are swallowed.
//   5. Return { topUpId, amountInr, newBalance }.
// Every step is idempotent, so after a crash or timeout the core simply runs
// fulfill() again and it finishes the remaining steps. No step can leave a
// half-done action that needs a human.

import WalletTopUp from "../../../models/WalletTopUp.js";
import { creditRechargeWallet } from "../../rechargeWalletService.js";
import { sendWalletTopUpReceipt } from "../../emailReceiptService.js";
import { getRazorpaySettings } from "../../../config/razorpay.js";
import {
  RazorpayFlowError,
  markStep,
  hasStep,
  paiseToInr,
  inrToPaise,
  razorpayDashboardPaymentUrl,
  RAZORPAY_METHOD_LABEL,
  RAZORPAY_ACTOR,
} from "../contract.js";

const PURPOSE = "wallet_topup";

const round2 = (n) => Math.round(Number(n) * 100) / 100;

const formatInr = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

const needsReview = (reviewReason) => ({ outcome: "needs_review", reviewReason });

/** Bookkeeping after money moved must not fail the fulfillment. */
const markStepSafe = async (record, step) => {
  try {
    await markStep(record, step);
  } catch (err) {
    console.error(
      `[razorpay] ${PURPOSE} ${record.razorpayOrderId}: could not record step ${step}:`,
      err?.message || err
    );
  }
};

/** @param {import("../contract.js").PrepareContext} ctx */
const prepareOrder = async ({ body, settings = getRazorpaySettings() }) => {
  const min = settings.topUpMinInr;
  const max = settings.topUpMaxInr;
  const limitsMessage = `Enter an amount between ${formatInr(min)} and ${formatInr(max)}.`;

  // Only a number or a numeric string (Number([500]) or Number(true) would also "work").
  const raw = body?.amount;
  const isNumericInput =
    typeof raw === "number" || (typeof raw === "string" && raw.trim() !== "");
  const parsed = isNumericInput ? Number(raw) : NaN;
  if (!Number.isFinite(parsed)) {
    throw new RazorpayFlowError(400, limitsMessage, "INVALID_AMOUNT");
  }

  const amountInr = round2(parsed);
  if (amountInr < min || amountInr > max) {
    throw new RazorpayFlowError(400, limitsMessage, "INVALID_AMOUNT");
  }

  const amountPaise = inrToPaise(amountInr);
  if (!Number.isInteger(amountPaise) || amountPaise < 100) {
    throw new RazorpayFlowError(400, limitsMessage, "INVALID_AMOUNT");
  }

  return {
    amountPaise,
    referenceId: null,
    snapshot: { amountInr },
    description: "Smart Wallet top-up",
    notes: {},
  };
};

/** @param {import("../contract.js").FulfillContext} ctx */
const fulfill = async ({ record, user }) => {
  const paymentId = record.razorpayPaymentId;
  const orderId = record.razorpayOrderId;
  if (!paymentId) {
    return needsReview(
      `No Razorpay payment id on order ${orderId} — check the payment in the Razorpay dashboard.`
    );
  }

  // 1. The wallet belongs to a user; without one there is nothing to credit.
  if (!user) {
    return needsReview(
      `User ${record.userId} no longer exists. Check whether WalletTopUp ${record.domainId} was credited; if not, refund Razorpay payment ${paymentId}.`
    );
  }

  const amountInr = paiseToInr(record.amount);
  const now = new Date();

  // 2. Create the WalletTopUp exactly once (fixed _id), already approved.
  const fields = {
    userId: record.userId,
    paymentAmount: amountInr,
    paymentMethod: RAZORPAY_METHOD_LABEL,
    transactionId: paymentId,
    paymentProofUrl: razorpayDashboardPaymentUrl(paymentId),
    payerName: `${user.firstName || ""} ${user.lastName || ""}`.trim() || "N/A",
    payerMobile: String(user.mobile || "").trim() || "N/A",
    payerEmail: String(user.email || "").trim() || "N/A",
    additionalNotes: `Paid online via Razorpay (order ${orderId})`,
    status: "approved",
    approvedAt: now,
    approvedBy: RAZORPAY_ACTOR,
    adminNotes: "Auto-approved: Razorpay payment captured",
    submittedAt: now,
    // timestamps are set by hand so that a re-entry (document already there)
    // writes nothing at all.
    createdAt: now,
    updatedAt: now,
  };

  let topUp;
  try {
    topUp = await WalletTopUp.findOneAndUpdate(
      { _id: record.domainId },
      { $setOnInsert: fields },
      {
        upsert: true,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true,
        timestamps: false,
      }
    );
  } catch (err) {
    // Two upserts on the same _id at once: the other one inserted it.
    if (err?.code !== 11000) throw err;
    topUp = await WalletTopUp.findById(record.domainId);
  }
  if (!topUp) {
    throw new Error(`WalletTopUp ${record.domainId} could not be created or read`);
  }

  if (
    topUp.userId !== record.userId ||
    topUp.status !== "approved" ||
    topUp.transactionId !== paymentId ||
    Math.abs(Number(topUp.paymentAmount) - amountInr) > 0.001
  ) {
    return needsReview(
      `WalletTopUp ${topUp._id} does not match Razorpay payment ${paymentId} (user ${topUp.userId}, status ${topUp.status}, amount ${topUp.paymentAmount}, expected ${amountInr}) — check it before crediting.`
    );
  }
  if (!hasStep(record, "topUpCreated")) await markStepSafe(record, "topUpCreated");

  // 3. Credit the Smart Wallet at most once per top-up.
  const { applied, wallet } = await creditRechargeWallet({
    userId: record.userId,
    amount: topUp.paymentAmount,
    totals: { totalAdded: 1 },
    dedupe: { "transactions.topUpId": { $ne: topUp._id } },
    txn: {
      type: "topup",
      description: `Smart Wallet top-up via Razorpay - Payment ID: ${paymentId}`,
      reference: paymentId,
      topUpId: topUp._id,
    },
  });
  if (!hasStep(record, "walletCredited")) await markStepSafe(record, "walletCredited");

  const newBalance = round2(wallet?.balance || 0);

  // 4. Receipt, once, and only by the call that actually credited.
  if (applied && !hasStep(record, "receiptSent")) {
    try {
      await sendWalletTopUpReceipt(
        topUp.toObject(),
        {
          userId: user.userId,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          mobile: user.mobile,
        },
        newBalance
      );
    } catch (emailError) {
      console.error(
        `[razorpay] ${PURPOSE} ${orderId}: receipt email failed:`,
        emailError?.message || emailError
      );
    }
    await markStepSafe(record, "receiptSent");
  }

  // 5. Done.
  return {
    outcome: applied ? "fulfilled" : "already_fulfilled",
    result: {
      topUpId: String(topUp._id),
      amountInr: topUp.paymentAmount,
      newBalance,
    },
  };
};

/** @type {import("../contract.js").PurposeHandler} */
const walletTopUpHandler = Object.freeze({
  purpose: PURPOSE,
  prepareOrder,
  fulfill,
});

export default walletTopUpHandler;
