// Razorpay purpose handler: regular package purchase ("package").
//
// Mirrors the side effects of paymentController.verifyPayment (the admin
// "Verify Payment & Activate User" button), but runs AFTER Razorpay captured
// the money. The PaymentVerification is created already "verified"
// (verifiedBy "razorpay"), so it never appears in the manual approval queue,
// and the Purchase / commission / receipt come from the same code the admin
// path uses (referralService.processPackagePurchase, sendPackagePurchaseReceipt).
// Deliberate difference: the user is only moved free -> active. kyc_verified and
// blocked users are left alone (the manual flow overwrites them with "active").
//
// prepareOrder: the package must exist and be active, its price must be >= Rs 1,
//   and the user must not have a manual payment for the same package under
//   review. Re-buying a package is allowed (same as the manual flow). Writes nothing.
//
// fulfill, in order ("S x" = step x written to RazorpayPayment.steps):
//   0. Sanity: payment id present, snapshot complete, amount == snapshot price,
//      user still exists. Otherwise needs_review (nothing written on a first attempt).
//   1. Reserve the purchaseId ONCE (snapshot.reservedPurchaseId, set only if
//      missing, then re-read from the DB). Every retry uses the same id; that is
//      what makes step 6 checkable. A Purchase with this id owned by another
//      user -> needs_review.
//   2. If no Purchase exists yet, the package must still exist. Deleted ->
//      needs_review before any side effect (refund).
//   3. PaymentVerification with _id = record.domainId, transactionId = payment id,
//      status "verified", purchaseId = the reserved id.               S verificationCreated
//      Re-entry: found by _id and checked to belong to this payment.
//      transactionId already used by a DIFFERENT record -> needs_review (nothing
//      delivered yet).
//   4. User.updateOne({ userId, status: "free" }) -> "active". Idempotent. S userActivated
//   5. Activation notification, at most once (S activationNotified is written
//      BEFORE sending; errors are swallowed).
//   6. Commission (the only step that is not idempotent):
//      a. Purchase {purchaseId} exists and S commissionDone is missing:
//         - any commissionDistributions entry still "pending": processPackagePurchase
//           stopped part-way (it saves the Purchase with "pending" entries first and
//           the final statuses only at the very end) -> some sponsors may be paid ->
//           needs_review.
//         - all entries "distributed"/"failed": it finished -> done.
//         - no entries at all: only the admin's unassigned share could be missing;
//           done if that wallet entry is found, else needs_review.
//      b. No Purchase: processPackagePurchase never got past its first write (the
//         Purchase insert happens before any wallet credit), so nothing was paid and
//         it is safe to (re)run: S commissionStarted -> processPackagePurchase(...,
//         purchaseId) -> S commissionDone. If it throws: Purchase now exists ->
//         needs_review; no Purchase -> rethrow (the core retries later).
//         Even two overlapping runs cannot both pay: the second Purchase insert fails
//         on the unique purchaseId and that run ends in needs_review.
//   7. Link verification.purchaseId / purchaseRecord (idempotent).    S verificationLinked
//   8. Receipt email at most once (S receiptSent before sending; errors swallowed;
//      we wait at most RECEIPT_WAIT_MS for SMTP so the request stays inside Vercel's limit).
//   9. Return fulfilled { verificationId, purchaseId, packageName }.
//   When step 6 ends in needs_review the Purchase exists (the user owns the package),
//   so steps 7-8 still run and needs_review is returned at the end.
//
// Re-entry after a crash or timeout at each point:
//   - before 3: nothing delivered; the retry starts over with the same purchaseId.
//   - after 3, 4 or 5: those steps are found done (or are no-ops) and it continues.
//   - in 6, before the Purchase insert: no Purchase -> safe re-run.
//   - in 6, after the Purchase insert: Purchase has "pending" entries -> needs_review.
//   - after 6: Purchase complete -> done; 7-9 finish (receipt not sent twice).

import Package from "../../../models/Package.js";
import PaymentVerification from "../../../models/PaymentVerification.js";
import Purchase from "../../../models/Purchase.js";
import User from "../../../models/User.js";
import Wallet from "../../../models/Wallet.js";
import RazorpayPayment from "../../../models/RazorpayPayment.js";
import referralService from "../../referralService.js";
import notificationService from "../../notificationService.js";
import { sendPackagePurchaseReceipt } from "../../emailReceiptService.js";
import { generatePurchaseId } from "../../../utils/purchaseIdGenerator.js";
import {
  RazorpayFlowError,
  markStep,
  hasStep,
  addWarning,
  paiseToInr,
  inrToPaise,
  razorpayDashboardPaymentUrl,
  RAZORPAY_METHOD_LABEL,
  RAZORPAY_ACTOR,
} from "../contract.js";

const PURPOSE = "package";

// Value written to Purchase.paymentMethod (added to the Purchase enum).
const PURCHASE_PAYMENT_METHOD = "razorpay";

// Longest we hold the request for the receipt email (Gmail SMTP).
const RECEIPT_WAIT_MS = 4000;

// When looking for wallet credits written by an earlier run, start this much
// before the recorded step time (clock jitter). Finding an unrelated credit only
// makes the answer more cautious (needs_review), never less.
const CREDIT_LOOKBACK_MARGIN_MS = 60 * 1000;

const OBJECT_ID_RE = /^[a-f\d]{24}$/i;

const tag = (record) => `[razorpay] ${PURPOSE} ${record?.razorpayOrderId || "?"}`;

const errText = (err) => String(err?.message || err || "unknown error").slice(0, 300);

const needsReview = (reviewReason, result) =>
  result ? { outcome: "needs_review", reviewReason, result } : { outcome: "needs_review", reviewReason };

/** Warnings are bookkeeping; failing to write one must not fail the fulfillment. */
const safeWarn = async (record, message) => {
  try {
    await addWarning(record, message);
  } catch (err) {
    console.error(`${tag(record)}: could not add warning:`, errText(err));
  }
};

const fullName = (user) => `${user?.firstName || ""} ${user?.lastName || ""}`.trim();

// Without SMTP credentials a receipt can never be sent (the manual flow would try and fail).
const emailConfigured = () => Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASSWORD);

const doneSteps = (record) => Object.keys(record?.steps || {}).join(", ") || "none";

/** Text shown in the Razorpay checkout window. */
const checkoutDescription = (name) => {
  const n = String(name || "").trim();
  return (/package$/i.test(n) ? n : `${n} package`).slice(0, 255);
};

/**
 * Wait for a promise, but give up waiting after `ms`. Rejections count as false.
 * The work itself is not cancelled.
 */
const TIMED_OUT = Symbol("timed out");
const waitAtMost = (promise, ms) => {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), ms);
    timer.unref?.();
  });
  return Promise.race([
    Promise.resolve(promise).then(
      (value) => value,
      () => false
    ),
    timeout,
  ]).finally(() => clearTimeout(timer));
};

/**
 * Is there any commission wallet transaction for purchases by `purchaserId`
 * created since `since` (minus a margin)? Uses the transactions.purchaserId index.
 * @returns {Promise<boolean|null>} null when `since` is unknown.
 */
const commissionCreditedSince = async (purchaserId, since) => {
  const t = since ? new Date(since).getTime() : NaN;
  if (!Number.isFinite(t)) return null;
  const from = new Date(t - CREDIT_LOOKBACK_MARGIN_MS);
  const hit = await Wallet.exists({
    transactions: {
      $elemMatch: { type: "commission", purchaserId, createdAt: { $gte: from } },
    },
  });
  return Boolean(hit);
};

/**
 * Reserve the purchaseId for this payment once. Concurrent or repeated calls
 * all end up with the value that was stored first.
 */
const reservePurchaseId = async (record) => {
  const current = record.snapshot?.reservedPurchaseId;
  if (current) return String(current);

  await RazorpayPayment.updateOne(
    { _id: record._id, "snapshot.reservedPurchaseId": { $exists: false } },
    { $set: { "snapshot.reservedPurchaseId": generatePurchaseId() } }
  );
  const fresh = await RazorpayPayment.findById(record._id).select("snapshot").lean();
  const reserved = fresh?.snapshot?.reservedPurchaseId;
  if (!reserved) throw new Error("Could not reserve a purchase id for this payment");

  record.snapshot = { ...(record.snapshot || {}), reservedPurchaseId: reserved };
  return String(reserved);
};

// ---------------------------------------------------------------------------
// prepareOrder
// ---------------------------------------------------------------------------

/** @type {import("../contract.js").PurposeHandler["prepareOrder"]} */
const prepareOrder = async ({ user, body }) => {
  if (!user?.userId) {
    throw new RazorpayFlowError(403, "Please log in again to continue.", "USER_REQUIRED");
  }

  const packageId = String(body?.packageId ?? "").trim();
  if (!OBJECT_ID_RE.test(packageId)) {
    throw new RazorpayFlowError(400, "Please choose a valid package.", "INVALID_PACKAGE");
  }

  const pkg = await Package.findOne({ _id: packageId, isActive: true })
    .select("name price")
    .lean();
  if (!pkg) {
    throw new RazorpayFlowError(404, "Package not found", "PACKAGE_NOT_FOUND");
  }

  const price = Number(pkg.price);
  const amountPaise = inrToPaise(price);
  if (!Number.isFinite(price) || price < 1 || !Number.isInteger(amountPaise) || amountPaise < 100) {
    throw new RazorpayFlowError(
      400,
      "This package cannot be paid online. Please use the manual payment option.",
      "AMOUNT_NOT_PAYABLE"
    );
  }

  const pendingManual = await PaymentVerification.exists({
    userId: user.userId,
    packageId: String(pkg._id),
    status: "pending",
  });
  if (pendingManual) {
    throw new RazorpayFlowError(
      409,
      "You already have a payment under review for this package.",
      "PENDING_MANUAL_VERIFICATION"
    );
  }

  return {
    amountPaise,
    referenceId: String(pkg._id),
    snapshot: {
      packageId: String(pkg._id),
      packageName: pkg.name,
      packagePrice: price,
    },
    description: checkoutDescription(pkg.name),
    notes: { packageName: String(pkg.name || "").slice(0, 200) },
  };
};

// ---------------------------------------------------------------------------
// fulfill helpers
// ---------------------------------------------------------------------------

/**
 * Step 3: find or create the verified PaymentVerification for this payment.
 * @returns {Promise<{ verification?: Object, created?: boolean, review?: string }>}
 */
const ensureVerification = async ({ record, user, purchaseId, packageName, now }) => {
  const paymentId = record.razorpayPaymentId;
  const snap = record.snapshot || {};

  let verification = await PaymentVerification.findById(record.domainId).lean();
  let created = false;

  if (!verification) {
    try {
      await PaymentVerification.create({
        _id: record.domainId,
        userId: record.userId,
        packageId: String(snap.packageId),
        packageName,
        packagePrice: Number(snap.packagePrice),
        paymentAmount: paiseToInr(record.amount),
        paymentMethod: RAZORPAY_METHOD_LABEL,
        transactionId: paymentId,
        paymentProofUrl: razorpayDashboardPaymentUrl(paymentId),
        payerName: fullName(user) || "N/A",
        payerMobile: user.mobile || "N/A",
        payerEmail: user.email || "N/A",
        additionalNotes: `Paid online via Razorpay (order ${record.razorpayOrderId})`,
        status: "verified",
        adminNotes: "Auto-verified: Razorpay payment captured",
        submittedAt: record.paidAt || now,
        verifiedAt: now,
        verifiedBy: RAZORPAY_ACTOR,
        purchaseId,
      });
      created = true;
    } catch (err) {
      if (err?.code !== 11000) throw err;
    }

    verification = await PaymentVerification.findById(record.domainId).lean();
    if (!verification) {
      // Duplicate key, and it is not our _id: the payment id is already the
      // transactionId of some other verification (e.g. a manual submission).
      const other = await PaymentVerification.findOne({ transactionId: paymentId })
        .select("_id userId status paymentMethod packageName")
        .lean();
      if (!other) {
        throw new Error("PaymentVerification insert hit a duplicate key, but no conflicting record was found");
      }
      return {
        review:
          `transactionId already used by another verification: Razorpay payment ${paymentId} is already the ` +
          `transactionId of PaymentVerification ${other._id} (user ${other.userId}, ${other.packageName || "?"}, ` +
          `method ${other.paymentMethod || "?"}, status ${other.status}). Nothing was delivered for this order. ` +
          `Check whether that record is a manual submission of this same payment; then refund this payment ` +
          `or deliver the package through that record.`,
      };
    }
  }

  if (
    verification.transactionId !== paymentId ||
    verification.userId !== record.userId ||
    String(verification.packageId) !== String(snap.packageId) ||
    (verification.purchaseId && verification.purchaseId !== purchaseId)
  ) {
    return {
      review:
        `PaymentVerification ${verification._id} (reserved for this order) does not match it ` +
        `(transactionId ${verification.transactionId}, user ${verification.userId}, ` +
        `package ${verification.packageId}, purchaseId ${verification.purchaseId || "none"}). ` +
        `Check it manually before delivering or refunding.`,
    };
  }
  if (verification.status !== "verified") {
    return {
      review:
        `PaymentVerification ${verification._id} for this payment is "${verification.status}" ` +
        `(changed outside the Razorpay flow). Steps done: ${doneSteps(record)}. ` +
        `Check it before delivering or refunding.`,
    };
  }

  return { verification, created };
};

/**
 * Step 6a: judge a Purchase that already exists for the reserved purchaseId.
 * @returns {Promise<string>} review reason, or "" when commission is complete.
 */
const judgeExistingPurchase = async (record, purchase) => {
  const dists = Array.isArray(purchase.commissionDistributions) ? purchase.commissionDistributions : [];
  const pending = dists.filter((d) => d?.status === "pending").length;

  if (pending > 0) {
    return (
      `Commission distribution may be incomplete for purchase ${purchase.purchaseId}: ${pending} of ` +
      `${dists.length} upline credits are still "pending" because the run stopped part-way. Some sponsors ` +
      `may already be paid. Compare the sponsors' wallet transactions (type commission, purchaserId ` +
      `${record.userId}, package "${purchase.packageName}") with the purchase's commissionDistributions and ` +
      `credit only the missing ones. Do not re-run or re-approve this purchase.`
    );
  }

  if (dists.length === 0) {
    // processPackagePurchase saved the Purchase with no upline entries; the only
    // later money write is the admin's "unassigned commission" entry.
    const credited = await commissionCreditedSince(record.userId, record.steps?.commissionStarted);
    if (credited !== true) {
      return (
        `Purchase ${purchase.purchaseId} has no upline commission entries and the run stopped before the ` +
        `commission step was confirmed; the admin wallet's "Unassigned commission" entry for it was not ` +
        `found. If package "${purchase.packageName}" has a commission structure, add that entry manually.`
      );
    }
  }

  return "";
};

// ---------------------------------------------------------------------------
// fulfill
// ---------------------------------------------------------------------------

/** @type {import("../contract.js").PurposeHandler["fulfill"]} */
const fulfill = async ({ record, user }) => {
  const now = new Date();
  const orderId = record.razorpayOrderId;
  const paymentId = record.razorpayPaymentId;
  const userId = record.userId;
  const snap = record.snapshot || {};

  // 0. Sanity checks. On a first attempt nothing has been written yet.
  if (!paymentId || !record.domainId) {
    return needsReview(
      `Record has no Razorpay payment id or no pre-allocated domainId, so it cannot be fulfilled. ` +
        `Check order ${orderId} in the Razorpay dashboard.`
    );
  }

  const packageId = String(snap.packageId || "");
  const snapPrice = Number(snap.packagePrice);
  if (!OBJECT_ID_RE.test(packageId) || !snap.packageName || !Number.isFinite(snapPrice)) {
    return needsReview(
      `Order snapshot has no valid package details. Nothing was delivered — refund payment ${paymentId}.`
    );
  }
  if (inrToPaise(snapPrice) !== record.amount) {
    return needsReview(
      `Amount mismatch: paid ${paiseToInr(record.amount)}, expected ${snapPrice} (package price at order time). ` +
        `Nothing was delivered — refund or adjust.`
    );
  }

  if (!user) {
    const started = Object.keys(record.steps || {}).length > 0;
    return needsReview(
      started
        ? `User ${userId} no longer exists; fulfillment stopped part-way (steps done: ${doneSteps(record)}; ` +
            `PaymentVerification ${record.domainId}, purchase ${snap.reservedPurchaseId || "not reserved"}). ` +
            `Check what was delivered, then refund or fix manually.`
        : `User ${userId} no longer exists. Nothing was delivered — refund payment ${paymentId}.`
    );
  }

  // 1. Stable purchaseId.
  const purchaseId = await reservePurchaseId(record);

  let purchase = await Purchase.findOne({ purchaseId }).lean();
  if (purchase && purchase.purchaserId !== userId) {
    return needsReview(
      `Reserved purchase id ${purchaseId} already belongs to a purchase by ${purchase.purchaserId}. ` +
        `No commission was paid for this order. Steps done: ${doneSteps(record)}. Fulfil it manually or refund.`
    );
  }

  // 2. Package must still exist while nothing has been bought yet.
  let livePkg = null;
  if (!purchase) {
    livePkg = await Package.findById(packageId).select("name isActive").lean();
    if (!livePkg) {
      const verificationExists = await PaymentVerification.exists({ _id: record.domainId });
      return needsReview(
        verificationExists
          ? `Package "${snap.packageName}" (${packageId}) was deleted after the order was created. ` +
              `PaymentVerification ${record.domainId} exists (verified) but no purchase or commission was ` +
              `created; the user may have been activated. Refund payment ${paymentId} or create the purchase manually.`
          : `Package "${snap.packageName}" (${packageId}) was deleted after the order was created. ` +
              `Nothing was delivered — refund payment ${paymentId}.`
      );
    }
  }

  // 3. Verified PaymentVerification.
  const packageNameForNewRecords = purchase?.packageName || livePkg?.name || snap.packageName;
  const ensured = await ensureVerification({
    record,
    user,
    purchaseId,
    packageName: packageNameForNewRecords,
    now,
  });
  if (ensured.review) return needsReview(ensured.review);
  const verification = ensured.verification;

  if (ensured.created) {
    if (livePkg && livePkg.name !== snap.packageName) {
      await safeWarn(
        record,
        `Package was renamed from "${snap.packageName}" to "${livePkg.name}" after the order; the current name was used.`
      );
    }
    if (livePkg && livePkg.isActive === false) {
      await safeWarn(record, `Package "${livePkg.name}" was deactivated after the order was created; it was delivered anyway.`);
    }
  }
  if (!hasStep(record, "verificationCreated")) await markStep(record, "verificationCreated");

  // 4. Activate free users only (never downgrade kyc_verified, never unblock).
  if (!hasStep(record, "userActivated")) {
    await User.updateOne({ userId, status: "free" }, { $set: { status: "active", activationDate: now } });
    if (user.status === "blocked") {
      await safeWarn(record, `User ${userId} is blocked; the package was delivered but the account was left blocked.`);
    }
    await markStep(record, "userActivated");
  }

  // 5. Activation notification, at most once.
  if (!hasStep(record, "activationNotified")) {
    await markStep(record, "activationNotified");
    try {
      await notificationService.createActivationNotification(
        userId,
        verification.packageName,
        verification.packagePrice
      );
    } catch (err) {
      console.error(`${tag(record)}: activation notification failed:`, errText(err));
    }
  }

  // 6. Purchase + commission.
  let reviewReason = "";
  if (purchase) {
    if (!hasStep(record, "commissionDone")) {
      reviewReason = await judgeExistingPurchase(record, purchase);
      if (!reviewReason) await markStep(record, "commissionDone");
    }
  } else if (hasStep(record, "commissionDone")) {
    return needsReview(
      `Commission was recorded as done but purchase ${purchaseId} no longer exists. Check the sponsors' ` +
        `wallets (purchaserId ${userId}) and recreate the purchase manually; do not re-run.`
    );
  } else {
    // No Purchase -> nothing has been paid for this purchaseId yet.
    await markStep(record, "commissionStarted");
    try {
      await referralService.processPackagePurchase({
        purchaserId: userId,
        packageId: verification.packageId,
        packageName: verification.packageName,
        packagePrice: verification.packagePrice,
        paymentMethod: PURCHASE_PAYMENT_METHOD,
        purchaseId,
      });
    } catch (err) {
      const createdPurchase = await Purchase.findOne({ purchaseId }).lean();
      if (!createdPurchase) throw err; // nothing was paid: the core retries
      purchase = createdPurchase;
      reviewReason =
        `Commission distribution failed part-way for purchase ${purchaseId} (${errText(err)}). Some sponsors ` +
        `may already be paid. Compare the sponsors' wallet transactions (type commission, purchaserId ${userId}, ` +
        `package "${verification.packageName}") with the purchase's commissionDistributions and credit only ` +
        `the missing ones. Do not re-run or re-approve this purchase.`;
    }
    if (!reviewReason) {
      await markStep(record, "commissionDone");
      purchase = await Purchase.findOne({ purchaseId }).lean();
      if (!purchase) throw new Error(`Purchase ${purchaseId} not found right after processPackagePurchase`);
    }
  }

  if (!reviewReason) {
    const failed = (purchase.commissionDistributions || []).filter((d) => d?.status === "failed");
    if (failed.length) {
      await safeWarn(
        record,
        `${failed.length} upline commission credit(s) failed for purchase ${purchaseId} ` +
          `(levels ${failed.map((d) => `L${d.level} ${d.sponsorId}`).join(", ").slice(0, 300)}). Credit them manually.`
      );
    }
  }

  // 7. Link the verification to the purchase.
  if (
    verification.purchaseId !== purchaseId ||
    String(verification.purchaseRecord || "") !== String(purchase._id)
  ) {
    await PaymentVerification.updateOne(
      { _id: verification._id },
      { $set: { purchaseId, purchaseRecord: purchase._id } }
    );
  }
  if (!hasStep(record, "verificationLinked")) await markStep(record, "verificationLinked");

  // 8. Receipt email, at most once.
  if (!hasStep(record, "receiptSent") && !emailConfigured()) {
    console.warn(`${tag(record)}: EMAIL_USER/EMAIL_PASSWORD not set; receipt email skipped`);
  } else if (!hasStep(record, "receiptSent")) {
    await markStep(record, "receiptSent");
    const sent = await waitAtMost(
      sendPackagePurchaseReceipt(
        purchase,
        { ...verification, purchaseId, purchaseRecord: purchase._id },
        {
          userId: user.userId,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          mobile: user.mobile,
        }
      ),
      RECEIPT_WAIT_MS
    );
    if (sent === TIMED_OUT) {
      console.warn(`${tag(record)}: receipt email still sending after ${RECEIPT_WAIT_MS}ms; not waiting`);
    } else if (sent !== true) {
      console.error(`${tag(record)}: receipt email was not sent`);
    }
  }

  // 9. Done.
  const result = {
    verificationId: String(verification._id),
    purchaseId,
    packageName: verification.packageName,
  };
  if (reviewReason) {
    console.error(`${tag(record)}: needs review: ${reviewReason.slice(0, 200)}`);
    return needsReview(reviewReason, result);
  }
  console.log(`${tag(record)}: fulfilled (purchase ${purchaseId}, payment ${paymentId})`);
  return { outcome: "fulfilled", result };
};

/** @type {import("../contract.js").PurposeHandler} */
const packageHandler = Object.freeze({ purpose: PURPOSE, prepareOrder, fulfill });

export default packageHandler;
