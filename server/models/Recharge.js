import mongoose from "mongoose";

const rechargeSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      ref: "User",
      index: true,
    },
    mobileNumber: {
      type: String,
      required: true,
    },
    operator: {
      type: String,
      required: true,
      enum: [
        "Airtel", "Vodafone", "BSNL TOPUP", "RELIANCE JIO", "Idea", "BSNL STV",
        "Airtel Postpaid", "Idea Postpaid", "Vodafone Postpaid", "JIO PostPaid", "BSNL Postpaid",
        "Tata Play", "Dish TV", "Airtel Digital TV", "Videocon d2h", "Sun Direct"
      ],
    },
    operatorCode: {
      type: String,
      required: true,
    },
    operatorApiCode: {
      type: String,
      default: "",
    },
    circle: {
      type: String,
      required: function() {
        // Circle is only required for prepaid recharges, not for DTH or postpaid
        return this.rechargeType === "prepaid";
      },
    },
    rechargeType: {
      type: String,
      enum: ["prepaid", "postpaid", "dth"],
      default: "prepaid",
    },
    amount: {
      type: Number,
      required: true,
      min: 1,
    },
    netAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    discountPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    discountApplied: {
      type: Boolean,
      default: false,
    },
    activeMemberSnapshot: {
      type: Boolean,
      default: false,
    },
    planId: {
      type: String,
      default: "",
    },
    planDescription: {
      type: String,
      default: "",
    },
    // aiTopUp API response
    aiTopUpOrderId: {
      type: String,
      default: "",
    },
    aiTopUpTransactionId: {
      type: String,
      default: "",
    },
    aiTopUpResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    providerCommission: {
      type: Number,
      default: 0,
      min: 0,
    },
    providerBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    providerReceiptUrl: {
      type: String,
      default: "",
    },
    providerResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    billDetails: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    billFetchedAt: {
      type: Date,
    },
    // Payment gateway details
    paymentMethod: {
      type: String,
      enum: ["wallet", "phonepe", "google_pay", "upi"],
      default: "wallet",
      required: true,
    },
    phonePeTransactionId: {
      type: String,
      default: "",
    },
    phonePeOrderId: {
      type: String,
      default: "",
    },
    phonePeResponse: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    // Transaction status
    status: {
      type: String,
      enum: [
        "pending", // Payment pending
        "payment_success", // Payment successful, recharge processing
        "processing", // Recharge processing with aiTopUp
        "success", // Recharge successful
        "failed", // Recharge failed
        "refunded", // Payment refunded
        "cancelled", // Transaction cancelled
      ],
      default: "pending",
      index: true,
    },
    // Admin commission
    adminCommission: {
      type: Number,
      default: 0,
      min: 0,
    },
    adminCommissionPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    // User commission
    userCommission: {
      type: Number,
      default: 0,
      min: 0,
    },
    userCommissionPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    commissionDistributed: {
      type: Boolean,
      default: false,
    },
    /** One-time coin bonus (10% of recharge in coin value) after successful recharge */
    rechargeBonusGranted: {
      type: Boolean,
      default: false,
    },
    rechargeBonusCoins: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Error handling
    failureReason: {
      type: String,
      default: "",
    },
    refundReason: {
      type: String,
      default: "",
    },
    refundTransactionId: {
      type: String,
      default: "",
    },
    // Timestamps
    paymentInitiatedAt: {
      type: Date,
    },
    paymentCompletedAt: {
      type: Date,
    },
    rechargeInitiatedAt: {
      type: Date,
    },
    rechargeCompletedAt: {
      type: Date,
    },
    refundedAt: {
      type: Date,
    },
    // Set once when the success receipt email is claimed, so it is sent only once
    receiptSentAt: {
      type: Date,
    },
    // 2 = created by the atomic lifecycle flow. Only these are checked and
    // finished automatically. No default on purpose: older records must stay
    // without it.
    lifecycleVersion: {
      type: Number,
    },
    // While set and in the future, the request that started this recharge is
    // still talking to the provider; other status checks must leave it alone.
    providerLeaseUntil: {
      type: Date,
    },
    // Reconcile job bookkeeping (services/rechargeReconcilerService.js).
    // Last time a status check was claimed for this recharge, and how many.
    lastStatusCheckAt: {
      type: Date,
    },
    statusCheckCount: {
      type: Number,
      default: 0,
    },
    // Set when the recharge became success/failed (payout or refund due);
    // settledAt once that payout/refund is fully done.
    settlementStartedAt: {
      type: Date,
    },
    settledAt: {
      type: Date,
    },
    // Settlement retries by the reconcile job.
    settleAttempts: {
      type: Number,
      default: 0,
    },
    lastSettleAttemptAt: {
      type: Date,
    },
    // Stuck (open too long, or settlement keeps failing): needs a person.
    needsReview: {
      type: Boolean,
      default: false,
    },
    adminNotes: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for faster queries
rechargeSchema.index({ userId: 1, createdAt: -1 });
rechargeSchema.index({ status: 1, createdAt: -1 });
rechargeSchema.index({ mobileNumber: 1 });
rechargeSchema.index({ aiTopUpOrderId: 1 });
rechargeSchema.index({ phonePeTransactionId: 1 });
rechargeSchema.index({ createdAt: -1 });
// Reconcile job: status sweep and settlement sweep.
rechargeSchema.index({ status: 1, lastStatusCheckAt: 1 });
rechargeSchema.index({ settledAt: 1, settlementStartedAt: 1 });

const Recharge = mongoose.model("Recharge", rechargeSchema);

export default Recharge;

