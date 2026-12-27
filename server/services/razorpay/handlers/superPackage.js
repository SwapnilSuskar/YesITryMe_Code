// Razorpay purpose handler: Super Package purchase ("super_package").
//
// Mirrors the "verified" branch of
// superPackageController.updateSuperPackagePaymentVerificationStatus (the admin
// Approve button), but runs AFTER Razorpay captured the money. The
// SuperPackagePaymentVerification is created already "verified" (verifiedBy
// "razorpay"), so it never appears in the manual approval queue. Commission is
// paid by the controller's own distributeSuperPackageCommissions (same amounts,
// descriptions and packageName on the wallet transactions, which the
// super-package commission reports filter on).
// Deliberate differences from the manual flow:
//   - the user is only moved free -> active (kyc_verified / blocked are left alone);
//   - purchaserName / payerName is the account name, not a typed-in name;
//   - activation + MLM level + notification run BEFORE the commission, so a
//     commission problem never leaves a paying user inactive.
//
// prepareOrder: the super package must exist and be active, price >= Rs 1, and
//   the user must not have a manual payment for it under review. Writes nothing.
//
// fulfill, in order ("S x" = step x written to RazorpayPayment.steps):
//   0. Sanity: payment id, snapshot, amount == snapshot price, user exists.
//      Otherwise needs_review (nothing written on a first attempt).
//   1. Reserve the purchaseId ONCE (SPP<ms><5 chars>, snapshot.reservedPurchaseId,
//      set only if missing, then re-read). Every retry uses the same id.
//   2. Unless commission is already settled, load the SuperPackage LIVE (the manual
//      flow reads its commissionStructure at approval time). Deleted -> needs_review
//      (before any side effect on a first attempt).
//   3. SuperPackagePaymentVerification with _id = record.domainId, transactionId =
//      payment id, status "verified", purchaseId = reserved id.     S verificationCreated
//      transactionId already used by a DIFFERENT record -> needs_review (nothing
//      delivered yet).
//   4. SuperPackagePurchase {purchaseId} (insert; duplicate key -> re-read; must
//      belong to this user). paymentMethod "razorpay", paymentStatus "completed",
//      status "active".                                              S purchaseCreated
//   5. Link verification.purchaseId / purchaseRecord (idempotent).    S verificationLinked
//   6. User.updateOne({ userId, status: "free" }) -> "active" (S userActivated);
//      updateUserMLMLevel (idempotent; failures only warn; S mlmLevelUpdated);
//      activation notification at most once (S activationNotified written BEFORE sending).
//   7. Commission (the only step that is not idempotent). distributeSuperPackageCommissions
//      credits wallets one by one and writes the purchase's commissionDistributions /
//      totalCommissionDistributed only in its final save, so:
//        - purchase already has distributions or a total > 0 -> it finished -> done.
//        - S commissionDone -> done.
//        - S commissionStarted without S commissionDone and the purchase is still empty ->
//          an earlier run stopped part-way. It ran under an earlier, now expired,
//          fulfillment lease, so it is no longer running. Look for commission wallet
//          transactions with purchaserId = this user created since it started: found ->
//          some sponsors may be paid -> needs_review; none -> nothing was paid, run again.
//        - live commissionStructure empty (Booster) -> nothing to pay -> S commissionDone.
//        - else S commissionStarted -> distributeSuperPackageCommissions(user, pkg,
//          purchaseDoc) -> S commissionDone. If it throws: the same wallet check decides
//          between needs_review (credits found) and rethrow (nothing paid; the core retries).
//   8. Receipt email at most once (S receiptSent before sending; errors swallowed;
//      we wait at most RECEIPT_WAIT_MS for SMTP so the request stays inside Vercel's limit).
//   9. Return fulfilled { verificationId, purchaseId, superPackageName }.
//   When step 7 ends in needs_review the purchase exists and the user is active, so the
//   receipt still goes out and needs_review is returned at the end.
//
// Re-entry after a crash or timeout at each point:
//   - before 3: nothing delivered; the retry starts over with the same purchaseId.
//   - after 3-6: those records are found (by _id / purchaseId) or the step is a no-op.
//   - in 7: decided from the purchase document and the wallet transactions (see above).
//   - after 7: purchase has its distributions -> done; 8-9 finish (receipt not sent twice).

import SuperPackage from "../../../models/SuperPackage.js";
import SuperPackagePaymentVerification from "../../../models/SuperPackagePaymentVerification.js";
import SuperPackagePurchase from "../../../models/SuperPackagePurchase.js";
import User from "../../../models/User.js";
import Wallet from "../../../models/Wallet.js";
import RazorpayPayment from "../../../models/RazorpayPayment.js";
import notificationService from "../../notificationService.js";
import { sendSuperPackagePurchaseReceipt } from "../../emailReceiptService.js";
import {
  distributeSuperPackageCommissions,
  updateUserMLMLevel,
} from "../../../controllers/superPackageController.js";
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

const PURPOSE = "super_package";

// Value written to SuperPackagePurchase.paymentMethod (added to its enum).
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

/** Same format as the manual approval: SPP + epoch ms + 5 random chars. */
const generateSuperPackagePurchaseId = () =>
  `SPP${Date.now()}${Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, "0")}`;

/** Text shown in the Razorpay checkout window. */
const checkoutDescription = (name) => {
  const n = String(name || "").trim();
  return (/package$/i.test(n) ? n : `${n} Super Package`).slice(0, 255);
};

const hasRecordedCommission = (purchase) =>
  Boolean(
    purchase &&
      ((Array.isArray(purchase.commissionDistributions) && purchase.commissionDistributions.length > 0) ||
        Number(purchase.totalCommissionDistributed) > 0)
  );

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
 * created since `since` (minus a margin)? distributeSuperPackageCommissions
 * writes purchaserId on every sponsor credit and on the admin's unassigned
 * entry. Uses the transactions.purchaserId index.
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
    { $set: { "snapshot.reservedPurchaseId": generateSuperPackagePurchaseId() } }
  );
  const fresh = await RazorpayPayment.findById(record._id).select("snapshot").lean();
  const reserved = fresh?.snapshot?.reservedPurchaseId;
  if (!reserved) throw new Error("Could not reserve a purchase id for this payment");

  record.snapshot = { ...(record.snapshot || {}), reservedPurchaseId: reserved };
  return String(reserved);
};

const partialRecordsText = async (record, purchaseId) => {
  const [verification, purchase] = await Promise.all([
    SuperPackagePaymentVerification.exists({ _id: record.domainId }),
    SuperPackagePurchase.exists({ purchaseId }),
  ]);
  if (!verification && !purchase) return "";
  return (
    `Already created: ${verification ? `verification ${record.domainId} (verified)` : "no verification"}, ` +
    `${purchase ? `purchase ${purchaseId} (active)` : "no purchase"}; the user may have been activated. `
  );
};

// ---------------------------------------------------------------------------
// prepareOrder
// ---------------------------------------------------------------------------

/** @type {import("../contract.js").PurposeHandler["prepareOrder"]} */
const prepareOrder = async ({ user, body }) => {
  if (!user?.userId) {
    throw new RazorpayFlowError(403, "Please log in again to continue.", "USER_REQUIRED");
  }

  const superPackageId = String(body?.superPackageId ?? "").trim();
  if (!OBJECT_ID_RE.test(superPackageId)) {
    throw new RazorpayFlowError(400, "Please choose a valid super package.", "INVALID_SUPER_PACKAGE");
  }

  const sp = await SuperPackage.findOne({ _id: superPackageId, isActive: true })
    .select("name price commissionStructure")
    .lean();
  if (!sp) {
    throw new RazorpayFlowError(404, "Super package not found", "SUPER_PACKAGE_NOT_FOUND");
  }

  const price = Number(sp.price);
  const amountPaise = inrToPaise(price);
  if (!Number.isFinite(price) || price < 1 || !Number.isInteger(amountPaise) || amountPaise < 100) {
    throw new RazorpayFlowError(
      400,
      "This super package cannot be paid online. Please use the manual payment option.",
      "AMOUNT_NOT_PAYABLE"
    );
  }

  const pendingManual = await SuperPackagePaymentVerification.exists({
    userId: user.userId,
    superPackageId: sp._id,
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
    referenceId: String(sp._id),
    snapshot: {
      superPackageId: String(sp._id),
      superPackageName: sp.name,
      superPackagePrice: price,
      hasCommission: Array.isArray(sp.commissionStructure) && sp.commissionStructure.length > 0,
    },
    description: checkoutDescription(sp.name),
    notes: { superPackageName: String(sp.name || "").slice(0, 200) },
  };
};

// ---------------------------------------------------------------------------
// fulfill helpers
// ---------------------------------------------------------------------------

/**
 * Step 3: find or create the verified SuperPackagePaymentVerification.
 * @returns {Promise<{ verification?: Object, created?: boolean, review?: string }>}
 */
const ensureVerification = async ({ record, user, purchaseId, superPackageName, now }) => {
  const paymentId = record.razorpayPaymentId;
  const snap = record.snapshot || {};

  let verification = await SuperPackagePaymentVerification.findById(record.domainId).lean();
  let created = false;

  if (!verification) {
    try {
      await SuperPackagePaymentVerification.create({
        _id: record.domainId,
        userId: record.userId,
        superPackageId: String(snap.superPackageId),
        superPackageName,
        superPackagePrice: Number(snap.superPackagePrice),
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

    verification = await SuperPackagePaymentVerification.findById(record.domainId).lean();
    if (!verification) {
      const other = await SuperPackagePaymentVerification.findOne({ transactionId: paymentId })
        .select("_id userId status paymentMethod superPackageName")
        .lean();
      if (!other) {
        throw new Error(
          "SuperPackagePaymentVerification insert hit a duplicate key, but no conflicting record was found"
        );
      }
      return {
        review:
          `transactionId already used by another verification: Razorpay payment ${paymentId} is already the ` +
          `transactionId of SuperPackagePaymentVerification ${other._id} (user ${other.userId}, ` +
          `${other.superPackageName || "?"}, method ${other.paymentMethod || "?"}, status ${other.status}). ` +
          `Nothing was delivered for this order. Check whether that record is a manual submission of this same ` +
          `payment; then refund this payment or deliver the package through that record.`,
      };
    }
  }

  if (
    verification.transactionId !== paymentId ||
    verification.userId !== record.userId ||
    String(verification.superPackageId) !== String(snap.superPackageId) ||
    (verification.purchaseId && verification.purchaseId !== purchaseId)
  ) {
    return {
      review:
        `SuperPackagePaymentVerification ${verification._id} (reserved for this order) does not match it ` +
        `(transactionId ${verification.transactionId}, user ${verification.userId}, ` +
        `super package ${verification.superPackageId}, purchaseId ${verification.purchaseId || "none"}). ` +
        `Check it manually before delivering or refunding.`,
    };
  }
  if (verification.status !== "verified") {
    return {
      review:
        `SuperPackagePaymentVerification ${verification._id} for this payment is "${verification.status}" ` +
        `(changed outside the Razorpay flow). Steps done: ${doneSteps(record)}. ` +
        `Check it before delivering or refunding.`,
    };
  }

  return { verification, created };
};

/**
 * Step 4: find or create the SuperPackagePurchase for the reserved purchaseId.
 * @returns {Promise<{ purchase?: Object, review?: string }>} lean purchase
 */
const ensurePurchase = async ({ record, user, verification, purchaseId, now }) => {
  let purchase = await SuperPackagePurchase.findOne({ purchaseId }).lean();

  if (!purchase) {
    try {
      await SuperPackagePurchase.create({
        purchaseId,
        purchaserId: record.userId,
        purchaserName: fullName(user) || verification.payerName || "N/A",
        superPackageId: verification.superPackageId,
        superPackageName: verification.superPackageName,
        superPackagePrice: verification.superPackagePrice,
        paymentMethod: PURCHASE_PAYMENT_METHOD,
        paymentStatus: "completed",
        status: "active",
        purchaseDate: now,
      });
    } catch (err) {
      if (err?.code !== 11000) throw err;
    }
    purchase = await SuperPackagePurchase.findOne({ purchaseId }).lean();
    if (!purchase) throw new Error(`SuperPackagePurchase ${purchaseId} not found after insert`);
  }

  if (
    purchase.purchaserId !== record.userId ||
    String(purchase.superPackageId) !== String(verification.superPackageId)
  ) {
    return {
      review:
        `Reserved purchase id ${purchaseId} belongs to another purchase (purchaser ${purchase.purchaserId}, ` +
        `super package ${purchase.superPackageId}). No commission was paid for this order. ` +
        `Steps done: ${doneSteps(record)}. Fulfil it manually or refund.`,
    };
  }

  return { purchase };
};

const interruptedReason = (purchaseId, userId, packageName) =>
  `Super package commission was interrupted for purchase ${purchaseId}: the distribution started but never ` +
  `finished, so the purchase has no distribution record, and commission wallet credits for purchaser ` +
  `${userId} since then could not be ruled out. Some sponsors may already be paid. Compare the sponsors' ` +
  `wallet transactions (type commission, purchaserId ${userId}, package "${packageName}") with the package's ` +
  `commission structure and credit only the missing levels; then fill the purchase's commissionDistributions. ` +
  `Do not re-run.`;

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

  const superPackageId = String(snap.superPackageId || "");
  const snapPrice = Number(snap.superPackagePrice);
  if (!OBJECT_ID_RE.test(superPackageId) || !snap.superPackageName || !Number.isFinite(snapPrice)) {
    return needsReview(
      `Order snapshot has no valid super package details. Nothing was delivered — refund payment ${paymentId}.`
    );
  }
  if (inrToPaise(snapPrice) !== record.amount) {
    return needsReview(
      `Amount mismatch: paid ${paiseToInr(record.amount)}, expected ${snapPrice} (super package price at ` +
        `order time). Nothing was delivered — refund or adjust.`
    );
  }

  if (!user) {
    const started = Object.keys(record.steps || {}).length > 0;
    return needsReview(
      started
        ? `User ${userId} no longer exists; fulfillment stopped part-way (steps done: ${doneSteps(record)}; ` +
            `verification ${record.domainId}, purchase ${snap.reservedPurchaseId || "not reserved"}). ` +
            `Check what was delivered, then refund or fix manually.`
        : `User ${userId} no longer exists. Nothing was delivered — refund payment ${paymentId}.`
    );
  }

  // 1. Stable purchaseId.
  const purchaseId = await reservePurchaseId(record);

  // 2. Live super package (needed for the commission structure).
  let livePkg = null;
  if (!hasStep(record, "commissionDone")) {
    livePkg = await SuperPackage.findById(superPackageId).lean();
    if (!livePkg) {
      const existing = await SuperPackagePurchase.findOne({ purchaseId })
        .select("commissionDistributions totalCommissionDistributed")
        .lean();
      if (!hasRecordedCommission(existing)) {
        if (hasStep(record, "commissionStarted")) {
          return needsReview(
            `${interruptedReason(purchaseId, userId, snap.superPackageName)} The super package ` +
              `(${superPackageId}) has also been deleted since, so the run cannot continue.`
          );
        }
        const already = await partialRecordsText(record, purchaseId);
        return needsReview(
          `Super package deleted; commission not paid. "${snap.superPackageName}" (${superPackageId}) was ` +
            `deleted after the order was created. ` +
            (already
              ? `${already}Refund payment ${paymentId}, or pay the commission manually.`
              : `Nothing was delivered — refund payment ${paymentId}.`)
        );
      }
      // Commission already recorded: the package is no longer needed.
    }
  }

  // 3. Verified SuperPackagePaymentVerification.
  const ensured = await ensureVerification({
    record,
    user,
    purchaseId,
    superPackageName: livePkg?.name || snap.superPackageName,
    now,
  });
  if (ensured.review) return needsReview(ensured.review);
  const verification = ensured.verification;

  if (ensured.created && livePkg) {
    if (livePkg.name !== snap.superPackageName) {
      await safeWarn(
        record,
        `Super package was renamed from "${snap.superPackageName}" to "${livePkg.name}" after the order; the current name was used.`
      );
    }
    if (livePkg.isActive === false) {
      await safeWarn(record, `Super package "${livePkg.name}" was deactivated after the order was created; it was delivered anyway.`);
    }
    const liveHasCommission = Array.isArray(livePkg.commissionStructure) && livePkg.commissionStructure.length > 0;
    if (typeof snap.hasCommission === "boolean" && snap.hasCommission !== liveHasCommission) {
      await safeWarn(
        record,
        `Super package commission structure changed after the order (${snap.hasCommission ? "had" : "had no"} ` +
          `commission then, ${liveHasCommission ? "has" : "has none"} now); the current structure was used.`
      );
    }
  }
  if (!hasStep(record, "verificationCreated")) await markStep(record, "verificationCreated");

  // 4. Purchase record.
  const ensuredPurchase = await ensurePurchase({ record, user, verification, purchaseId, now });
  if (ensuredPurchase.review) return needsReview(ensuredPurchase.review);
  let purchase = ensuredPurchase.purchase;
  if (!hasStep(record, "purchaseCreated")) await markStep(record, "purchaseCreated");

  // 5. Link the verification to the purchase.
  if (
    verification.purchaseId !== purchaseId ||
    String(verification.purchaseRecord || "") !== String(purchase._id)
  ) {
    await SuperPackagePaymentVerification.updateOne(
      { _id: verification._id },
      { $set: { purchaseId, purchaseRecord: purchase._id } }
    );
  }
  if (!hasStep(record, "verificationLinked")) await markStep(record, "verificationLinked");

  // 6. Activation (free users only), MLM level, activation notification.
  if (!hasStep(record, "userActivated")) {
    await User.updateOne({ userId, status: "free" }, { $set: { status: "active", activationDate: now } });
    if (user.status === "blocked") {
      await safeWarn(record, `User ${userId} is blocked; the super package was delivered but the account was left blocked.`);
    }
    await markStep(record, "userActivated");
  }

  if (!hasStep(record, "mlmLevelUpdated")) {
    try {
      await updateUserMLMLevel(userId);
      await markStep(record, "mlmLevelUpdated");
    } catch (err) {
      console.error(`${tag(record)}: MLM level update failed:`, errText(err));
      await safeWarn(record, `Could not update the user's MLM level (${errText(err)}).`);
    }
  }

  if (!hasStep(record, "activationNotified")) {
    await markStep(record, "activationNotified");
    try {
      await notificationService.createActivationNotification(
        userId,
        verification.superPackageName,
        verification.superPackagePrice
      );
    } catch (err) {
      console.error(`${tag(record)}: activation notification failed:`, errText(err));
    }
  }

  // 7. Commission.
  let reviewReason = "";
  const commissionPackageName = livePkg?.name || verification.superPackageName;

  if (hasStep(record, "commissionDone")) {
    // done earlier
  } else if (hasRecordedCommission(purchase)) {
    // distributeSuperPackageCommissions reached its final save; only our step mark is missing.
    await markStep(record, "commissionDone");
  } else {
    if (hasStep(record, "commissionStarted")) {
      // An earlier run started paying and never confirmed: it threw (and we rethrew because
      // no credit was found), or it was killed and its fulfillment lease has expired.
      // Either way it is no longer running, so the wallets tell us whether it paid anyone.
      const credited = await commissionCreditedSince(userId, record.steps.commissionStarted);
      if (credited !== false) reviewReason = interruptedReason(purchaseId, userId, commissionPackageName);
    }

    if (!reviewReason) {
      const structure = Array.isArray(livePkg?.commissionStructure) ? livePkg.commissionStructure : [];
      if (!livePkg) {
        // Cannot happen (step 2 returns when the package is missing and nothing is recorded).
        throw new Error(`Super package ${superPackageId} not loaded for commission`);
      }
      if (structure.length === 0) {
        // Booster-style package: the manual flow distributes nothing.
        await markStep(record, "commissionDone");
      } else {
        const purchaseDoc = await SuperPackagePurchase.findOne({ purchaseId });
        if (!purchaseDoc) throw new Error(`SuperPackagePurchase ${purchaseId} disappeared before commission`);

        await markStep(record, "commissionStarted");
        try {
          await distributeSuperPackageCommissions(user, livePkg, purchaseDoc);
        } catch (err) {
          // It stops at the first wallet error; earlier credits stay. Its final purchase
          // save is its last action, so a recorded purchase means it actually finished.
          // If either check below fails we rethrow: commissionStarted is recorded, so the
          // retry goes through the re-entry branch above, which re-checks the wallets.
          const after = await SuperPackagePurchase.findOne({ purchaseId })
            .select("commissionDistributions totalCommissionDistributed")
            .lean();
          if (!hasRecordedCommission(after)) {
            const credited = await commissionCreditedSince(userId, record.steps.commissionStarted);
            if (credited !== true) throw err; // nothing was paid: the core retries
            reviewReason =
              `Super package commission failed part-way for purchase ${purchaseId} (${errText(err)}). ` +
              interruptedReason(purchaseId, userId, commissionPackageName);
          } else {
            console.warn(`${tag(record)}: commission error after the purchase was recorded:`, errText(err));
          }
        }
        if (!reviewReason) await markStep(record, "commissionDone");
        purchase = (await SuperPackagePurchase.findOne({ purchaseId }).lean()) || purchase;
      }
    }
  }

  // 8. Receipt email, at most once.
  if (!hasStep(record, "receiptSent") && !emailConfigured()) {
    console.warn(`${tag(record)}: EMAIL_USER/EMAIL_PASSWORD not set; receipt email skipped`);
  } else if (!hasStep(record, "receiptSent")) {
    await markStep(record, "receiptSent");
    const sent = await waitAtMost(
      sendSuperPackagePurchaseReceipt(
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
    superPackageName: verification.superPackageName,
  };
  if (reviewReason) {
    console.error(`${tag(record)}: needs review: ${reviewReason.slice(0, 200)}`);
    return needsReview(reviewReason, result);
  }
  console.log(`${tag(record)}: fulfilled (purchase ${purchaseId}, payment ${paymentId})`);
  return { outcome: "fulfilled", result };
};

/** @type {import("../contract.js").PurposeHandler} */
const superPackageHandler = Object.freeze({ purpose: PURPOSE, prepareOrder, fulfill });

export default superPackageHandler;
