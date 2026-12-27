import mongoose from "mongoose";
import { RAZORPAY_PURPOSES } from "../config/razorpay.js";

// One document per Razorpay order. This is the single source of truth for an
// online payment: what it is for, how much, whether Razorpay says it is paid,
// and whether we have delivered what was paid for (fulfillment).
//
// Status flow:
//   created ──(captured payment verified)──> paid ──(claim)──> fulfilling ──> fulfilled
//                                                                   │
//                                                                   └──> needs_review ──(admin)──> resolved
//   created ──(too old, never paid)──> expired
//
// "fulfilling" is held by one worker at a time through fulfillmentLeaseUntil.
// If that worker dies (Vercel timeout), the lease expires and another worker
// (webhook retry, status check, reconcile cron) can claim it again. Handlers
// use the `steps` journal to resume safely.

export const RAZORPAY_PAYMENT_STATUSES = Object.freeze([
  "created",
  "paid",
  "fulfilling",
  "fulfilled",
  "needs_review",
  "expired",
  "resolved",
]);

const extraPaymentSchema = new mongoose.Schema(
  {
    paymentId: { type: String, required: true },
    amount: { type: Number, default: 0 }, // paise
    status: { type: String, default: "" },
    seenAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const razorpayPaymentSchema = new mongoose.Schema(
  {
    // Razorpay order id (order_xxx). Unique: one record per Razorpay order.
    razorpayOrderId: { type: String, required: true, unique: true, trim: true },
    receipt: { type: String, required: true, trim: true },

    purpose: { type: String, required: true, enum: RAZORPAY_PURPOSES },
    userId: { type: String, required: true, trim: true }, // YITM... user id string

    // What is being paid for: packageId / superPackageId / productOrderId (as string).
    // null for wallet_topup.
    referenceId: { type: String, default: null },

    // Pre-allocated _id of the record that fulfillment creates
    // (PaymentVerification / SuperPackagePaymentVerification / WalletTopUp).
    // For product_order it is the existing ProductOrder _id.
    // Inserting with a fixed _id makes "create the record" idempotent.
    domainId: { type: mongoose.Schema.Types.ObjectId, required: true },

    // Plain JSON copied at order time (names, prices, etc.) so fulfillment does
    // not depend on data that may change between order and payment.
    snapshot: { type: mongoose.Schema.Types.Mixed, default: {} },

    amount: { type: Number, required: true, min: 100 }, // paise, integer
    currency: { type: String, default: "INR" },

    status: {
      type: String,
      enum: RAZORPAY_PAYMENT_STATUSES,
      default: "created",
    },

    // Set once a captured payment is accepted. NO default on purpose:
    // the partial unique index below only covers documents where it is a string.
    razorpayPaymentId: { type: String, trim: true },
    paymentMethod: { type: String, default: "" }, // upi / card / netbanking / wallet (from Razorpay)
    paidAt: { type: Date, default: null },
    paidVia: {
      type: String,
      enum: ["checkout", "webhook", "reconcile", "status_check", "admin_check", null],
      default: null,
    },

    // Fulfillment bookkeeping
    fulfillmentAttempts: { type: Number, default: 0 },
    fulfillmentLeaseUntil: { type: Date, default: null },
    fulfillmentStartedAt: { type: Date, default: null },
    fulfilledAt: { type: Date, default: null },
    fulfillmentResult: { type: mongoose.Schema.Types.Mixed, default: null },
    // Step journal written by handlers: { stepName: Date }. See services/razorpay/contract.js.
    steps: { type: mongoose.Schema.Types.Mixed, default: {} },

    reviewReason: { type: String, default: "" }, // why an admin must look at it
    lastError: { type: String, default: "" }, // last internal error (not shown to users)
    lastPaymentError: { type: String, default: "" }, // last failed payment attempt reason from Razorpay
    warnings: { type: [String], default: [] }, // non-blocking notes for admins

    // Provider polling (reconcile / status checks of unpaid orders)
    lastProviderCheckAt: { type: Date, default: null },
    providerCheckCount: { type: Number, default: 0 },

    // Any further captured payment on the same order (should not happen; needs a refund).
    extraPayments: { type: [extraPaymentSchema], default: [] },

    lastWebhookEventId: { type: String, default: "" },

    // Admin resolution of needs_review
    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: String, default: null },
    resolutionNote: { type: String, default: "" },
  },
  { timestamps: true, minimize: false }
);

razorpayPaymentSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: "string" } } }
);
razorpayPaymentSchema.index({ status: 1, updatedAt: 1 });
razorpayPaymentSchema.index({ userId: 1, purpose: 1, referenceId: 1, status: 1, createdAt: -1 });
razorpayPaymentSchema.index({ purpose: 1, referenceId: 1, status: 1 });
razorpayPaymentSchema.index({ createdAt: -1 });

const RazorpayPayment = mongoose.model("RazorpayPayment", razorpayPaymentSchema);
export default RazorpayPayment;
