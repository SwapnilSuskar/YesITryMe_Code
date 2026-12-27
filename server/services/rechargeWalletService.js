import RechargeWallet from "../models/RechargeWallet.js";

/**
 * Every change to a RechargeWallet (Smart Wallet) balance goes through here.
 *
 * Each change is a single MongoDB update using $inc, so two requests at the
 * same moment can't overwrite each other's balance. A debit only applies if
 * the balance is high enough, checked inside that same update. Each change
 * carries a unique key (usually `reference`), so repeating it does nothing.
 *
 * Never change `wallet.balance` in memory and call save().
 */

const round2 = (value) => Math.round(Number(value) * 100) / 100;

// Older code saved unrounded balances (e.g. 50.04999999), so allow tiny float drift.
const BALANCE_EPSILON = 0.001;

/** Returns the amount rounded to paise, or null if it isn't a positive number. */
export const toWalletAmount = (value) => {
  const amount = round2(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};

const requireAmount = (value) => {
  const amount = toWalletAmount(value);
  if (!amount) {
    throw new Error(`Wallet amount must be a positive number (got ${value})`);
  }
  return amount;
};

const buildInc = (balanceDelta, amount, totals = {}) => {
  const inc = { balance: balanceDelta };
  for (const [field, factor] of Object.entries(totals)) {
    inc[field] = round2(amount * factor);
  }
  return inc;
};

const buildTxn = (txn, amount) => {
  if (!txn?.type || !txn?.description) {
    throw new Error("Wallet transaction needs a type and a description");
  }
  return {
    status: "completed",
    createdAt: new Date(),
    ...txn,
    amount: txn.amount ?? amount,
  };
};

/**
 * Rounds away float drift (e.g. 49.999999999 -> 50) on the balance and the
 * running totals just changed. Totals never go below 0 (balance is guarded
 * by the debit filter). The filter matches only the exact values we just
 * read, so if another write changed them in between, this does nothing.
 */
const tidyBalance = async (wallet, session, fields = ["balance"]) => {
  if (!wallet) return wallet;
  const filter = { _id: wallet._id };
  const set = {};
  for (const field of fields) {
    const value = wallet[field];
    if (typeof value !== "number") continue;
    let rounded = round2(value) || 0; // also turns -0 into 0
    if (field !== "balance" && rounded < 0) rounded = 0;
    if (rounded !== value) {
      filter[field] = value;
      set[field] = rounded;
    }
  }
  if (!Object.keys(set).length) return wallet;
  const result = await RechargeWallet.updateOne(filter, { $set: set }, { session });
  if (result.modifiedCount) Object.assign(wallet, set);
  return wallet;
};

/** Gets the user's wallet, creating it if needed. Safe to call concurrently. */
export const ensureRechargeWallet = (userId) =>
  RechargeWallet.getOrCreateWallet(userId);

/**
 * Takes money out of the wallet, but only if the balance covers it.
 *
 * Returns the updated wallet, or null when the balance is too low (or the
 * same `txn.reference` was already applied). Nothing changes on null.
 *
 * `totals` lists running-total fields to raise by the amount,
 * e.g. { totalSpent: 1 } or { totalTransferredOut: 1 }.
 */
export const debitRechargeWallet = async ({
  userId,
  amount,
  txn,
  totals = { totalSpent: 1 },
  session,
} = {}) => {
  const amt = requireAmount(amount);
  const filter = { userId, balance: { $gte: amt - BALANCE_EPSILON } };
  if (txn?.reference) {
    filter["transactions.reference"] = { $ne: txn.reference };
  }

  const wallet = await RechargeWallet.findOneAndUpdate(
    filter,
    {
      $inc: buildInc(-amt, amt, totals),
      $push: { transactions: buildTxn(txn, amt) },
    },
    { new: true, session }
  );
  return tidyBalance(wallet, session, ["balance", ...Object.keys(totals)]);
};

/**
 * Adds money to the wallet, at most once per unique key.
 *
 * The key is `txn.reference` unless `dedupe` gives another filter,
 * e.g. { "transactions.topUpId": { $ne: topUpId } }.
 *
 * Returns { applied, wallet }. applied is false when this credit was
 * already made earlier.
 *
 * Inside a transaction (`session` given), call ensureRechargeWallet()
 * before starting it, because creating a wallet can race.
 */
export const creditRechargeWallet = async ({
  userId,
  amount,
  txn,
  totals = { totalAdded: 1 },
  dedupe,
  session,
} = {}) => {
  const amt = requireAmount(amount);
  if (!session) await ensureRechargeWallet(userId);

  const filter = { userId };
  if (dedupe) {
    Object.assign(filter, dedupe);
  } else if (txn?.reference) {
    filter["transactions.reference"] = { $ne: txn.reference };
  }

  const wallet = await RechargeWallet.findOneAndUpdate(
    filter,
    {
      $inc: buildInc(amt, amt, totals),
      $push: { transactions: buildTxn(txn, amt) },
    },
    { new: true, session }
  );

  if (!wallet) {
    const existing = await RechargeWallet.findOne({ userId }).session(
      session || null
    );
    if (!existing) {
      throw new Error(`Recharge wallet not found for user ${userId}`);
    }
    return { applied: false, wallet: existing };
  }

  return {
    applied: true,
    wallet: await tidyBalance(wallet, session, ["balance", ...Object.keys(totals)]),
  };
};

/**
 * Refunds a recharge payment exactly once.
 *
 * Applies only if the wallet has the debit `RECHARGE_WALLET_<id>` and no
 * refund `RECHARGE_WALLET_REFUND_<id>` yet. Leave `amount` out to refund
 * exactly what the debit took.
 *
 * Returns the updated wallet, or null when there is nothing to refund
 * (never debited, or already refunded).
 */
export const refundRechargePayment = async ({
  userId,
  rechargeId,
  amount,
  description,
  session,
} = {}) => {
  const debitRef = `RECHARGE_WALLET_${rechargeId}`;
  const refundRef = `RECHARGE_WALLET_REFUND_${rechargeId}`;

  let refundAmount = amount;
  if (refundAmount === undefined || refundAmount === null) {
    const found = await RechargeWallet.findOne(
      { userId, "transactions.reference": debitRef },
      { "transactions.$": 1 }
    ).session(session || null);
    if (!found) return null; // never debited
    refundAmount = Math.abs(found.transactions[0].amount);
  }
  const amt = requireAmount(refundAmount);

  const wallet = await RechargeWallet.findOneAndUpdate(
    {
      userId,
      $and: [
        { "transactions.reference": debitRef },
        { "transactions.reference": { $ne: refundRef } },
      ],
    },
    {
      $inc: { balance: amt, totalRefunded: amt, totalSpent: -amt },
      $push: {
        transactions: buildTxn(
          {
            type: "recharge_refund",
            description: description || "Refund for failed recharge",
            reference: refundRef,
            rechargeId,
          },
          amt
        ),
      },
    },
    { new: true, session }
  );
  return tidyBalance(wallet, session, ["balance", "totalRefunded", "totalSpent"]);
};
