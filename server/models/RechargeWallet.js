import mongoose from "mongoose";

const rechargeTransactionSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: [
      'topup',
      'recharge_payment',
      'recharge_refund',
      'admin_adjustment',
      'transfer_in',
      'transfer_out',
    ],
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  description: {
    type: String,
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'completed', 'failed', 'cancelled'],
    default: 'completed'
  },
  reference: {
    type: String,
    required: false
  },
  rechargeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Recharge',
    required: false
  },
  topUpId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'WalletTopUp',
    required: false
  },
  adminNotes: {
    type: String,
    required: false
  },
  counterpartyUserId: {
    type: String,
    required: false,
    index: true,
  },
  counterpartyMobile: {
    type: String,
    required: false,
  },
  counterpartyName: {
    type: String,
    required: false,
  },
  note: {
    type: String,
    required: false,
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

const rechargeWalletSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true,
    unique: true,
    ref: 'User'
  },
  balance: {
    type: Number,
    default: 0,
    min: 0
  },
  totalAdded: {
    type: Number,
    default: 0,
    min: 0
  },
  totalSpent: {
    type: Number,
    default: 0,
    min: 0
  },
  totalTransferredIn: {
    type: Number,
    default: 0,
    min: 0
  },
  totalTransferredOut: {
    type: Number,
    default: 0,
    min: 0
  },
  totalRefunded: {
    type: Number,
    default: 0,
    min: 0
  },
  transactions: [rechargeTransactionSchema],
  isActive: {
    type: Boolean,
    default: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Indexes for faster queries (userId already has a unique index above)
rechargeWalletSchema.index({ 'transactions.createdAt': -1 });
rechargeWalletSchema.index({ 'transactions.type': 1 });
rechargeWalletSchema.index({ 'transactions.status': 1 });
rechargeWalletSchema.index({ 'transactions.rechargeId': 1 });
rechargeWalletSchema.index({ 'transactions.topUpId': 1 });
rechargeWalletSchema.index({ 'transactions.counterpartyUserId': 1 });
rechargeWalletSchema.index({ isActive: 1 });
rechargeWalletSchema.index({ createdAt: -1 });
rechargeWalletSchema.index({ updatedAt: -1 });

// Get the user's wallet, creating it if needed.
// One upsert instead of find-then-insert, so two first-time calls at once
// don't fail with a duplicate key error.
// Don't change balance on the returned doc and save() it; use
// services/rechargeWalletService.js instead.
rechargeWalletSchema.statics.getOrCreateWallet = async function(userId) {
  try {
    return await this.findOneAndUpdate(
      { userId },
      { $setOnInsert: { userId } },
      // timestamps: false so reading an existing wallet doesn't write updatedAt
      { upsert: true, new: true, setDefaultsOnInsert: true, timestamps: false }
    );
  } catch (error) {
    // Lost the race to create it: the wallet exists now.
    if (error?.code === 11000) {
      return this.findOne({ userId });
    }
    throw error;
  }
};

const RechargeWallet = mongoose.model("RechargeWallet", rechargeWalletSchema);

export default RechargeWallet;

