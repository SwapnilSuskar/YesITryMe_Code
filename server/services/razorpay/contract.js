// Shared contract for the Razorpay integration.
//
// The core (paymentService.js) knows nothing about packages, wallets or shop
// orders. Each payment "purpose" has a handler in ./handlers/ that implements
// the PurposeHandler interface below. The core calls:
//   handler.prepareOrder(...)  when the user clicks Pay (before the Razorpay order exists)
//   handler.fulfill(...)       after a captured payment is verified (exclusive lease held)
//
// EXACTLY-ONCE RULES (read before writing a handler)
// 1. The core guarantees only ONE fulfill() runs at a time per payment (lease).
//    But fulfill() can be called AGAIN for the same payment after a crash or a
//    Vercel timeout (lease expired). So fulfill() must be RE-ENTRANT:
//    - every step must be idempotent, or guarded by the `steps` journal;
//    - a step that cannot be safely repeated and may have run partially
//      (e.g. commission distribution that was started but not confirmed done)
//      must make fulfill() return { outcome: "needs_review" } instead of redoing it.
// 2. Record a step with markStep() right BEFORE starting a non-idempotent action
//    ("xStarted") and right AFTER it finishes ("xDone"). On re-entry:
//    started && !done  -> the action may be half done -> needs_review (unless you
//    can prove from the database that nothing happened / everything happened).
// 3. fulfill() may throw for transient problems (DB hiccup). The core then puts
//    the payment back to "paid" and retries later (up to maxFulfillAttempts),
//    so a throw must never leave a half-done non-idempotent action unrecorded.
// 4. Never trust amounts from the client. Use record.amount (paise) and record.snapshot.
// 5. Never call record.save(): `record` is a plain object. Use markStep() or
//    RazorpayPayment.updateOne() for bookkeeping.
// 6. Do not send emails/notifications twice: guard them with steps
//    (e.g. "receiptSent", "notified").

import RazorpayPayment from "../../models/RazorpayPayment.js";

/**
 * Error with an HTTP status and a message that is safe to show to the user.
 * prepareOrder() throws this for precondition failures (400/403/404/409).
 */
export class RazorpayFlowError extends Error {
  /**
   * @param {number} httpStatus
   * @param {string} message user-facing message
   * @param {string} [code] machine-readable code, e.g. "PENDING_MANUAL_VERIFICATION"
   */
  constructor(httpStatus, message, code = "RAZORPAY_ERROR") {
    super(message);
    this.name = "RazorpayFlowError";
    this.httpStatus = httpStatus;
    this.code = code;
  }
}

/**
 * Record a fulfillment step in the payment's journal (RazorpayPayment.steps).
 * Also updates the in-memory record so hasStep() sees it immediately.
 * @param {{_id: any, steps?: Object}} record
 * @param {string} step e.g. "verificationCreated", "commissionStarted"
 * @param {Object} [extraSet] additional top-level $set fields (optional)
 */
export const markStep = async (record, step, extraSet = {}) => {
  const at = new Date();
  await RazorpayPayment.updateOne(
    { _id: record._id },
    { $set: { [`steps.${step}`]: at, ...extraSet } }
  );
  record.steps = { ...(record.steps || {}), [step]: at };
  return at;
};

/** @returns {boolean} whether markStep(record, step) has happened */
export const hasStep = (record, step) => Boolean(record?.steps && record.steps[step]);

/** Add a non-blocking warning for admins (deduped). */
export const addWarning = async (record, message) => {
  await RazorpayPayment.updateOne({ _id: record._id }, { $addToSet: { warnings: String(message) } });
};

/** Paise (integer) -> rupees (number with 2 decimals). */
export const paiseToInr = (paise) => Math.round(Number(paise) || 0) / 100;

/** Rupees -> paise (integer). Returns NaN for bad input. */
export const inrToPaise = (inr) => {
  const n = Number(inr);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(Math.round(n * 100 * 100) / 100); // avoid 0.1+0.2 style errors
};

/**
 * Link shown to admins instead of a screenshot for online payments.
 * Fills required "paymentProofUrl" fields on manual-flow models.
 */
export const razorpayDashboardPaymentUrl = (paymentId) =>
  `https://dashboard.razorpay.com/app/payments/${encodeURIComponent(paymentId)}`;

/** The text written into paymentMethod fields of manual-flow records. */
export const RAZORPAY_METHOD_LABEL = "Razorpay";

/** verifiedBy / approvedBy value used when the system (not an admin) approves. */
export const RAZORPAY_ACTOR = "razorpay";

/**
 * @typedef {Object} PreparedOrder
 * @property {number} amountPaise           integer >= 100 (Razorpay minimum is Rs 1)
 * @property {string|null} referenceId      what is paid for (packageId / superPackageId / productOrderId), null for wallet_topup
 * @property {Object} snapshot              plain JSON stored on RazorpayPayment.snapshot (names, prices, ...)
 * @property {string} description           short text shown in the Razorpay checkout window (<= 255 chars)
 * @property {Object<string,string>} [notes] extra Razorpay order notes (string values, keep it small)
 * @property {import("mongoose").Types.ObjectId} [domainId] product_order only: the existing ProductOrder _id.
 *                                          Other purposes omit it and the core pre-allocates a new ObjectId.
 * @property {boolean} [blockIfInFlight]    default true when referenceId is set: refuse a new order while another
 *                                          payment for the same user+purpose+referenceId is paid/fulfilling.
 */

/**
 * @typedef {Object} FulfillResult
 * @property {"fulfilled"|"already_fulfilled"|"needs_review"} outcome
 * @property {Object} [result]       plain JSON saved to RazorpayPayment.fulfillmentResult and returned to the client.
 *   package:        { verificationId, purchaseId, packageName }
 *   super_package:  { verificationId, purchaseId, superPackageName }
 *   wallet_topup:   { topUpId, amountInr, newBalance }
 *   product_order:  { productOrderId, orderNumber, orderStatus }
 * @property {string} [reviewReason] REQUIRED when outcome is "needs_review": what an admin must check/do (e.g. refund).
 */

/**
 * @typedef {Object} FulfillContext
 * @property {Object} record   lean RazorpayPayment (status "fulfilling", lease held by this call). Fields:
 *   _id, razorpayOrderId, razorpayPaymentId, purpose, userId, referenceId, domainId, snapshot,
 *   amount (paise), currency, paymentMethod, paidAt, steps, fulfillmentAttempts
 * @property {Object|null} user lean User without password (userId, firstName, lastName, email, mobile, status, isActive, ...),
 *                              null if the user no longer exists
 * @property {Object|null} payment the Razorpay payment entity if the caller has it, else null. Prefer record fields.
 * @property {ReturnType<import("../../config/razorpay.js").getRazorpaySettings>} settings
 */

/**
 * @typedef {Object} PrepareContext
 * @property {Object} user  lean User without password (already checked: exists, not blocked, isActive !== false)
 * @property {Object} body  request body (untrusted). Purpose-specific fields:
 *   package: { packageId }, super_package: { superPackageId },
 *   wallet_topup: { amount } (rupees), product_order: { productOrderId }
 * @property {ReturnType<import("../../config/razorpay.js").getRazorpaySettings>} settings
 */

/**
 * @typedef {Object} PurposeHandler
 * @property {string} purpose  one of RAZORPAY_PURPOSES
 * @property {(ctx: PrepareContext) => Promise<PreparedOrder>} prepareOrder
 *   Validate preconditions and compute the amount from the DATABASE. Throw RazorpayFlowError for user errors.
 *   Must not write anything that cannot be thrown away if the user never pays.
 * @property {(ctx: FulfillContext) => Promise<FulfillResult>} fulfill
 *   Deliver what was paid for, exactly once, re-entrant (see rules at the top of this file).
 */
