import mongoose from "mongoose";

const coinTransactionSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: [
        "view",
        "like",
        "comment",
        "share",
        "subscribe",
        "activation_bonus",
        "withdrawal",
        "admin_adjust",
        "referral_bonus",
        "recharge_bonus",
        "product_order",
      ],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    reference: {
      type: String,
    },
    metadata: {
      type: Object,
      default: {},
    },
    status: {
      type: String,
      enum: ["pending", "completed", "failed", "cancelled", "rejected"],
      default: "completed",
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const coinWalletSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      unique: true,
      ref: "User",
      index: true,
    },
    balance: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalEarned: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalWithdrawn: {
      type: Number,
      default: 0,
      min: 0,
    },
    activeIncome: {
      type: Number,
      default: 0,
      min: 0,
    },
    activationBonusGranted: {
      type: Boolean,
      default: false,
    },
    transactions: [coinTransactionSchema],
  },
  { timestamps: true, optimisticConcurrency: true }
);

// Match the live balance and append its ledger entry in the same write.
// Refresh the caller's document because existing controllers read wallet.balance.
async function applyEntry(wallet, entry, increments, conditions = {}, fields = {}) {
  const updated = await wallet.constructor.findOneAndUpdate(
    { _id: wallet._id, ...conditions },
    {
      $inc: { ...increments, __v: 1 },
      $push: { transactions: entry },
      ...(Object.keys(fields).length ? { $set: fields } : {}),
    },
    { new: true, runValidators: true, lean: true }
  );
  if (!updated) return false;
  wallet.init(updated);
  return true;
}

function positiveCoins(amount) {
  const value = Number(amount);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error("Amount must be positive");
  return value;
}

coinWalletSchema.methods.addCoins = async function (type, amount, metadata = {}, reference) {
  const value = positiveCoins(amount);
  const inc = { balance: value, totalEarned: value };
  if (["view", "like", "comment", "subscribe"].includes(type) && value >= 1000) {
    inc.activeIncome = value;
  }
  const activation = type === "activation_bonus";
  const conditions = activation ? { activationBonusGranted: { $ne: true } } : {};
  if (reference) conditions["transactions.reference"] = { $ne: reference };
  const applied = await applyEntry(this, { type, amount: value, metadata, reference }, inc,
    conditions, activation ? { activationBonusGranted: true } : {});
  if (!applied) throw new Error(activation ? "Activation bonus already granted" : "Coin credit already applied");
  return this;
};

coinWalletSchema.methods.deductCoins = async function (type, amount, metadata = {}, reference) {
  const value = positiveCoins(amount);
  const conditions = { balance: { $gte: value } };
  const debit = { type, reference, amount: { $lt: 0 } };
  if (reference) conditions.transactions = { $not: { $elemMatch: debit } };
  const applied = await applyEntry(this, { type, amount: -value, metadata, reference },
    { balance: -value, totalWithdrawn: value }, conditions);
  if (!applied) {
    // A retry after the last coin was spent must still report a duplicate.
    if (reference && await this.constructor.exists({ _id: this._id, transactions: { $elemMatch: debit } })) {
      throw new Error("These coins were already applied for this order");
    }
    throw new Error("Insufficient coins");
  }
  return this;
};

coinWalletSchema.methods.restoreCoins = async function (type, amount, metadata = {}, reference) {
  const value = positiveCoins(amount);
  const conditions = { totalWithdrawn: { $gte: value } };
  if (reference) conditions["transactions.reference"] = { $ne: reference };
  const applied = await applyEntry(this, { type, amount: value, metadata, reference },
    { balance: value, totalWithdrawn: -value }, conditions);
  if (!applied) {
    if (reference && await this.constructor.exists({ _id: this._id, "transactions.reference": reference })) {
      throw new Error("Refund already processed for this reference");
    }
    throw new Error("Refund exceeds withdrawn coins");
  }
  return this;
};

coinWalletSchema.methods.addTransaction = async function (type, amount, metadata = {}, reference, status = "completed") {
  const applied = await applyEntry(this, { type, amount, metadata, reference, status }, {},
    reference ? { "transactions.reference": { $ne: reference } } : {});
  if (!applied) throw new Error("Transaction already recorded");
  return this;
};

coinWalletSchema.statics.getOrCreateWallet = async function (userId) {
  if (!userId) throw new Error("Wallet requires a user ID");
  const wallet = await this.findOne({ userId });
  if (wallet) return wallet;
  try {
    return await this.create({ userId });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return this.findOne({ userId }).orFail();
  }
};

export default mongoose.model("CoinWallet", coinWalletSchema);
