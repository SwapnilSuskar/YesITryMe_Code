import mongoose from "mongoose";

const walletTopUpSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      ref: "User",
    },
    paymentAmount: {
      type: Number,
      required: true,
      min: 1,
    },
    paymentMethod: {
      type: String,
      required: true,
      // "Razorpay" is set only by the online-payment flow
      // (services/razorpay/handlers/walletTopUp.js); see the pre("validate") guard below.
      enum: ["UPI", "Bank Transfer", "Paytm", "PhonePe", "Google Pay", "Razorpay"],
    },
    transactionId: {
      type: String,
      required: true,
      trim: true,
    },
    paymentProofUrl: {
      type: String,
      required: true,
    },
    payerName: {
      type: String,
      required: true,
      trim: true,
    },
    payerMobile: {
      type: String,
      required: true,
      trim: true,
    },
    payerEmail: {
      type: String,
      required: true,
      trim: true,
    },
    additionalNotes: {
      type: String,
      trim: true,
      default: "",
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    adminNotes: {
      type: String,
      trim: true,
      default: "",
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    approvedBy: {
      type: String,
      default: null,
      ref: "User",
    },
    rejectedAt: {
      type: Date,
      default: null,
    },
    rejectedBy: {
      type: String,
      default: null,
      ref: "User",
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { timestamps: true }
);

// Indexes for better query performance
walletTopUpSchema.index({ userId: 1, status: 1 });
walletTopUpSchema.index({ status: 1, submittedAt: -1 });
walletTopUpSchema.index({ approvedBy: 1, approvedAt: -1 });

// Razorpay top-ups are created by the server with findOneAndUpdate (upsert),
// already approved by "razorpay". Document validation (new WalletTopUp().save(),
// i.e. the manual submit form) must keep refusing "Razorpay" exactly like before
// the enum value was added, so a user can't submit a manual request that looks
// like an online payment. Same error as the enum validator gives.
walletTopUpSchema.pre("validate", function (next) {
  if (this.paymentMethod === "Razorpay" && this.approvedBy !== "razorpay") {
    this.invalidate(
      "paymentMethod",
      "`{VALUE}` is not a valid enum value for path `{PATH}`.",
      this.paymentMethod,
      "enum"
    );
  }
  next();
});

const WalletTopUp = mongoose.model("WalletTopUp", walletTopUpSchema);

export default WalletTopUp;

