// Razorpay purpose handler: shop order payment ("product_order").
//
// Mirrors productOrderController.adminVerifyProductOrder (deduct the reserved
// coins, confirm the order, distribute shop rewards), but on an order that is
// still "awaiting_payment" and without an admin. The ProductOrder itself is
// the domain record: record.domainId === order._id, record.referenceId === String(order._id).
//
// prepareOrder: the order must belong to the user, be "awaiting_payment", not
//   be claimed by another Razorpay payment, have amountPayable >= Rs 1, and the
//   user must still have the coins the order applied (minus coins reserved by
//   their OTHER open orders). The amount comes from the stored order. Writes nothing.
//
// fulfill, in order (re-entrant; the core holds a lease so only one runs at a time):
//   1. Re-read the order. Confirmed by THIS payment with commissions done
//      -> already_fulfilled. Missing / other user / amount mismatch -> needs_review.
//   2. Atomic claim: set razorpayPaymentId etc. only if the order is still
//      awaiting_payment, has no razorpayPaymentId and no commissions. The status
//      stays "awaiting_payment" until step 4, but the manual proof submit refuses
//      orders with a razorpayPaymentId. No match -> if razorpayPaymentId is ours,
//      an earlier attempt claimed it: resume; otherwise (rejected / confirmed /
//      manual proof submitted / deleted / paid by another payment) -> needs_review
//      with a refund reason. The money is captured, so we never just fail.
//   3. Coins (step "coinsDone"): if coinsApplied > 0 and not yet deducted,
//      deductCoins with the same reference the manual flow uses
//      (PRODUCT_ORDER_<orderNumber>). "already applied" counts as deducted;
//      coinsDeducted is persisted right away. "Insufficient coins" does NOT
//      abort: coinDeductionFailed = true + an admin warning, and the order is
//      still confirmed. Re-entry: the persisted flags decide, nothing is deducted twice.
//   4. Commission (steps "commissionStarted" / "commissionDone"): wallet credits
//      are not idempotent. Re-entry with commissionStarted but not done ->
//      needs_review (may be half paid). Otherwise markStep commissionStarted ->
//      distributeProductOrderWalletCommissions(orderDoc) (in memory) -> ONE
//      conditional findOneAndUpdate that confirms the order and stores the
//      commission fields -> markStep commissionDone. A throw during the
//      distribution -> needs_review right away. A throw while saving the order
//      is rethrown: on retry, step 1 sees a confirmed order (write landed) or
//      step 4 sees started-but-not-done (needs_review).
//   5. Return { productOrderId, orderNumber, orderStatus: "confirmed" }.

import ProductOrder from "../../../models/ProductOrder.js";
import CoinWallet from "../../../models/Coin.js";
import { sumPendingCoinsCommitted } from "../../../controllers/productOrderController.js";
import { distributeProductOrderWalletCommissions } from "../../productOrderCommissionService.js";
import {
  RazorpayFlowError,
  markStep,
  hasStep,
  addWarning,
  paiseToInr,
  inrToPaise,
  RAZORPAY_METHOD_LABEL,
  RAZORPAY_ACTOR,
} from "../contract.js";

const PURPOSE = "product_order";

const COINS_PER_RUPEE = 100;
const COIN_REASON = "product_checkout_razorpay";
// Exact messages thrown by CoinWallet.deductCoins (models/Coin.js).
const COINS_ALREADY_APPLIED = "These coins were already applied for this order";
const COINS_INSUFFICIENT = "Insufficient coins";

const OBJECT_ID_RE = /^[a-f\d]{24}$/i;

const needsReview = (reviewReason) => ({ outcome: "needs_review", reviewReason });

const orderLabel = (order, record) =>
  order?.orderNumber || record?.snapshot?.orderNumber || String(record?.referenceId || "");

const buildResult = (order) => ({
  productOrderId: String(order._id),
  orderNumber: order.orderNumber,
  orderStatus: "confirmed",
});

/** Confirmed by THIS Razorpay payment, with commissions recorded. */
const isDoneByThisPayment = (order, paymentId) =>
  Boolean(
    order &&
      order.status === "confirmed" &&
      order.razorpayPaymentId === paymentId &&
      order.productCommissionsDistributed === true
  );

const deletedReason = (record, paymentId) =>
  `Product order ${record.snapshot?.orderNumber || record.referenceId} (${record.domainId}) no longer exists (deleted) — refund Razorpay payment ${paymentId}.`;

/** Why an order that was paid online can't be claimed for this payment. */
const unclaimableReason = (order, paymentId) => {
  const ref = order.orderNumber;
  if (order.razorpayPaymentId && order.razorpayPaymentId !== paymentId) {
    return `Order ${ref} was already paid with another Razorpay payment (${order.razorpayPaymentId}) — refund this payment (${paymentId}).`;
  }
  if (order.status === "payment_submitted") {
    return `Order ${ref} already has a manual payment proof (UTR ${order.transactionId || "?"}) — verify one payment and refund the other (Razorpay payment ${paymentId}).`;
  }
  if (order.status !== "awaiting_payment") {
    return `Order ${ref} was already ${order.status} — refund this Razorpay payment (${paymentId}).`;
  }
  if (order.productCommissionsDistributed) {
    return `Order ${ref} already has its shop rewards distributed — refund this Razorpay payment (${paymentId}).`;
  }
  return `Order ${ref} could not be claimed for Razorpay payment ${paymentId} — check it and refund if needed.`;
};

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

const notPayableMessage = (status) => {
  switch (status) {
    case "payment_submitted":
      return "You have already submitted a payment proof for this order. Please wait for it to be verified.";
    case "confirmed":
      return "This order is already paid and confirmed.";
    case "rejected":
      return "This order was rejected and can no longer be paid. Please place a new order.";
    case "cancelled":
      return "This order was cancelled and can no longer be paid. Please place a new order.";
    default:
      return "This order can't be paid right now.";
  }
};

/** @param {import("../contract.js").PrepareContext} ctx */
const prepareOrder = async ({ user, body }) => {
  const productOrderId = String(body?.productOrderId ?? "").trim();
  if (!OBJECT_ID_RE.test(productOrderId)) {
    throw new RazorpayFlowError(400, "Invalid order.", "INVALID_ORDER_ID");
  }

  const order = await ProductOrder.findById(productOrderId).lean();
  if (!order || order.userId !== user?.userId) {
    throw new RazorpayFlowError(404, "Order not found", "ORDER_NOT_FOUND");
  }

  if (order.status !== "awaiting_payment") {
    throw new RazorpayFlowError(409, notPayableMessage(order.status), "ORDER_NOT_PAYABLE");
  }
  if (order.razorpayPaymentId || order.productCommissionsDistributed) {
    throw new RazorpayFlowError(
      409,
      "A payment for this order has already been received and is being processed.",
      "ORDER_ALREADY_PAID"
    );
  }

  const amountPayable = Number(order.amountPayable);
  if (!Number.isFinite(amountPayable) || amountPayable < 1) {
    throw new RazorpayFlowError(
      400,
      "Use the manual payment option for orders under ₹1",
      "AMOUNT_TOO_SMALL"
    );
  }
  const amountPaise = inrToPaise(amountPayable);

  // The coin discount is only taken from the wallet after payment, so make sure
  // the coins are still there before the user pays.
  const coinsApplied = Number(order.coinsApplied) || 0;
  if (coinsApplied > 0 && !order.coinsDeducted) {
    const wallet = await CoinWallet.findOne({ userId: order.userId }).select("balance").lean();
    const balance = Number(wallet?.balance) || 0;
    // Includes this order (awaiting_payment, coins not deducted).
    const pendingAll = await sumPendingCoinsCommitted(order.userId);
    const pendingOthers = Math.max(0, pendingAll - coinsApplied);
    if (balance - pendingOthers < coinsApplied) {
      throw new RazorpayFlowError(
        409,
        `This order uses ${coinsApplied} coins (₹${coinsApplied / COINS_PER_RUPEE}) as a discount, but your coin balance is no longer enough. Please place a new order.`,
        "INSUFFICIENT_COINS"
      );
    }
  }

  return {
    amountPaise,
    referenceId: String(order._id),
    domainId: order._id,
    snapshot: {
      productOrderId: String(order._id),
      orderNumber: order.orderNumber,
      amountPayable,
      coinsApplied,
    },
    description: `Shop order ${order.orderNumber}`,
    notes: { orderNumber: String(order.orderNumber) },
  };
};

/**
 * Deducts the order's coins once. Returns { deducted: true } when the coins are
 * (now or already) taken, { deducted: false, balance } when the user is short.
 * Other errors are thrown (transient; the core retries and the reference
 * PRODUCT_ORDER_<orderNumber> prevents a second deduction).
 */
const deductOrderCoins = async (order, coinsApplied) => {
  const wallet = await CoinWallet.getOrCreateWallet(order.userId);
  try {
    await wallet.deductCoins(
      "product_order",
      coinsApplied,
      { orderNumber: order.orderNumber, reason: COIN_REASON },
      `PRODUCT_ORDER_${order.orderNumber}`
    );
    return { deducted: true };
  } catch (err) {
    const message = String(err?.message || "");
    if (message === COINS_ALREADY_APPLIED) return { deducted: true };
    if (message === COINS_INSUFFICIENT) {
      return { deducted: false, balance: Number(wallet.balance) || 0 };
    }
    throw err;
  }
};

/** @param {import("../contract.js").FulfillContext} ctx */
const fulfill = async ({ record }) => {
  const paymentId = record.razorpayPaymentId;
  const orderId = record.domainId;
  if (!paymentId) {
    return needsReview(
      `No Razorpay payment id on order ${record.razorpayOrderId} — check the payment in the Razorpay dashboard.`
    );
  }

  // 1. Re-read the order.
  let order = await ProductOrder.findById(orderId).lean();
  if (!order) return needsReview(deletedReason(record, paymentId));
  if (isDoneByThisPayment(order, paymentId)) {
    return { outcome: "already_fulfilled", result: buildResult(order) };
  }
  if (order.userId !== record.userId) {
    return needsReview(
      `Order ${order.orderNumber} belongs to ${order.userId}, but Razorpay payment ${paymentId} was made by ${record.userId} — refund it.`
    );
  }
  if (inrToPaise(order.amountPayable) !== record.amount) {
    return needsReview(
      `Amount mismatch on order ${order.orderNumber}: paid ₹${paiseToInr(record.amount)}, order payable is ₹${order.amountPayable} — refund or adjust.`
    );
  }

  // 2. Claim the order for this payment.
  if (order.razorpayPaymentId !== paymentId) {
    const claimed = await ProductOrder.findOneAndUpdate(
      {
        _id: orderId,
        userId: record.userId,
        status: "awaiting_payment",
        razorpayPaymentId: { $exists: false },
        productCommissionsDistributed: { $ne: true },
      },
      {
        $set: {
          razorpayPaymentId: paymentId,
          razorpayOrderId: record.razorpayOrderId,
          paymentGateway: "razorpay",
          paidAt: record.paidAt || new Date(),
          paymentMethod: RAZORPAY_METHOD_LABEL,
          transactionId: paymentId,
        },
      },
      { new: true, lean: true }
    );

    if (claimed) {
      order = claimed;
      await markStepSafe(record, "orderClaimed");
    } else {
      order = await ProductOrder.findById(orderId).lean();
      if (!order) return needsReview(deletedReason(record, paymentId));
      if (order.razorpayPaymentId !== paymentId) {
        return needsReview(unclaimableReason(order, paymentId));
      }
      // Our own earlier attempt claimed it (its reply was lost): resume.
    }
  }

  // The order is ours from here on. It must still be open.
  if (order.status !== "awaiting_payment" || order.productCommissionsDistributed) {
    if (isDoneByThisPayment(order, paymentId)) {
      return { outcome: "already_fulfilled", result: buildResult(order) };
    }
    return needsReview(
      `Order ${order.orderNumber} changed to "${order.status}" (rewards distributed: ${Boolean(order.productCommissionsDistributed)}) while Razorpay payment ${paymentId} was being processed — check it and refund if needed.`
    );
  }

  // 3. Coins.
  if (!hasStep(record, "coinsDone")) {
    const coinsApplied = Number(order.coinsApplied) || 0;
    if (coinsApplied > 0 && !order.coinsDeducted && !order.coinDeductionFailed) {
      const coins = await deductOrderCoins(order, coinsApplied);
      if (coins.deducted) {
        await ProductOrder.updateOne({ _id: orderId }, { $set: { coinsDeducted: true } });
      } else {
        // The money is already captured: confirm anyway and tell the admins.
        // Warning first, so it is never lost if the flag write fails (the
        // retry would then just try the deduction again).
        await addWarning(
          record,
          `Coins NOT deducted for order ${order.orderNumber}: it applied ${coinsApplied} coins (₹${coinsApplied / COINS_PER_RUPEE} discount) but the user had ${coins.balance}. The order was confirmed anyway because the payment is captured — recover the difference or adjust the coins manually.`
        );
        await ProductOrder.updateOne({ _id: orderId }, { $set: { coinDeductionFailed: true } });
      }
    }
    await markStep(record, "coinsDone");
  }

  // 4. Commission (shop rewards) + confirm.
  const orderDoc = await ProductOrder.findById(orderId);
  if (!orderDoc) {
    return needsReview(
      `${deletedReason(record, paymentId)} It was deleted during fulfillment; coins may have been deducted and refunded by the delete.`
    );
  }
  if (
    orderDoc.productCommissionsDistributed ||
    orderDoc.status !== "awaiting_payment" ||
    orderDoc.razorpayPaymentId !== paymentId
  ) {
    if (isDoneByThisPayment(orderDoc, paymentId)) {
      return { outcome: "already_fulfilled", result: buildResult(orderDoc) };
    }
    return needsReview(
      `Order ${orderDoc.orderNumber} changed to "${orderDoc.status}" (rewards distributed: ${Boolean(orderDoc.productCommissionsDistributed)}) before its shop rewards were paid for Razorpay payment ${paymentId} — check it and refund if needed.`
    );
  }

  if (hasStep(record, "commissionStarted")) {
    // Started by an earlier attempt but the order was never confirmed:
    // some wallets may already be credited. Don't pay again.
    return needsReview(
      `Shop commission distribution may be incomplete for order ${orderDoc.orderNumber} (an earlier attempt stopped part-way). Check the buyer/upline wallets for this order number before confirming the order manually; do not re-run the distribution.`
    );
  }

  await markStep(record, "commissionStarted");
  try {
    await distributeProductOrderWalletCommissions(orderDoc);
  } catch (distErr) {
    console.error(
      `[razorpay] ${PURPOSE} ${record.razorpayOrderId}: commission distribution failed:`,
      distErr?.message || distErr
    );
    return needsReview(
      `Shop commission distribution failed part-way for order ${orderDoc.orderNumber}: ${String(distErr?.message || distErr).slice(0, 200)}. Some wallets may already be credited — check them before confirming the order manually; do not re-run the distribution.`
    );
  }

  const plain = orderDoc.toObject();
  const now = new Date();
  let adminNotes = `Auto-confirmed via Razorpay ${record.razorpayOrderId} / ${paymentId}`;
  if (plain.coinDeductionFailed) {
    adminNotes += " — coins NOT deducted (insufficient balance)";
  }

  // One conditional write: confirm + record the distribution.
  // If it throws, the retry resolves it (see step 1 / commissionStarted above).
  const confirmed = await ProductOrder.findOneAndUpdate(
    {
      _id: orderId,
      razorpayPaymentId: paymentId,
      status: "awaiting_payment",
      productCommissionsDistributed: { $ne: true },
    },
    {
      $set: {
        status: "confirmed",
        verifiedAt: now,
        verifiedBy: RAZORPAY_ACTOR,
        adminNotes,
        coinsDeducted: Boolean(plain.coinsDeducted),
        commissionDistributions: plain.commissionDistributions || [],
        totalCommissionDistributed: plain.totalCommissionDistributed || 0,
        productCommissionsDistributed: true,
        commissionsDistributedAt: plain.commissionsDistributedAt || now,
      },
    },
    { new: true, lean: true }
  );

  if (!confirmed) {
    const current = await ProductOrder.findById(orderId).lean();
    return needsReview(
      `Shop rewards were paid for order ${plain.orderNumber}, but the order changed before it could be confirmed (now: ${current ? `"${current.status}"` : "deleted"}) — check the order and the wallets.`
    );
  }

  await markStepSafe(record, "commissionDone");

  // 5. Done.
  return { outcome: "fulfilled", result: buildResult(confirmed) };
};

/** @type {import("../contract.js").PurposeHandler} */
const productOrderHandler = Object.freeze({
  purpose: PURPOSE,
  prepareOrder,
  fulfill,
});

export default productOrderHandler;
