import Wallet from "../models/Wallet.js";
import CoinWallet from "../models/Coin.js";
import User from "../models/User.js";

/**
 * Payouts for a successful recharge: admin and user commission (main Wallet)
 * and the 10% coin bonus (CoinWallet).
 *
 * Each credit is one MongoDB update with $inc + $push, filtered on "this
 * reference is not in the wallet yet". Running it twice, or at the same
 * time, credits once. Never change a balance in memory and call save().
 */

const round2 = (value) => Math.round(Number(value) * 100) / 100;

// Rounded to paise, or null if not a positive finite number.
const toAmount = (value) => {
  const amount = round2(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};

const isDuplicateKey = (error) => error?.code === 11000;

/**
 * Creates the wallet if missing (schema defaults filled in). Does not touch
 * an existing wallet. Safe to call concurrently.
 */
const ensureWallet = async (Model, userId) => {
  const now = new Date();
  try {
    await Model.updateOne(
      { userId },
      { $setOnInsert: { userId, createdAt: now, updatedAt: now } },
      { upsert: true, setDefaultsOnInsert: true, timestamps: false }
    );
  } catch (error) {
    // Another request created it first.
    if (!isDuplicateKey(error)) throw error;
  }
};

/**
 * Applies $inc + $push once per reference.
 * Returns the updated wallet (lean, only the new transaction in
 * `transactions`), or null if this reference was already credited.
 */
const creditOnce = async (Model, userId, inc, txn) => {
  // A missing userId would drop out of the filter and match any wallet.
  if (typeof userId !== "string" || !userId) {
    throw new Error(`${Model.modelName} credit needs a userId (got ${userId})`);
  }
  const filter = { userId, "transactions.reference": { $ne: txn.reference } };
  const update = { $inc: inc, $push: { transactions: txn } };
  // new: true returns the doc right after this update, so the last
  // transaction is the one we pushed. Skip loading the whole history.
  const options = { new: true, lean: true, projection: { transactions: { $slice: -1 } } };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const wallet = await Model.findOneAndUpdate(filter, update, options);
    if (wallet) return wallet;

    // No match: already credited, or there was no wallet yet (it may have
    // been created since, so check the reference, not just the wallet).
    if (await Model.exists({ userId, "transactions.reference": txn.reference })) {
      return null;
    }
    await ensureWallet(Model, userId);
  }
  throw new Error(`Could not credit ${Model.modelName} for user ${userId}`);
};

/**
 * Rounds float drift (e.g. 49.999999 -> 50) on the given fields. Matches
 * only the exact values we just read, so a newer write is never undone.
 * Best effort: the credit is already applied.
 */
const tidyTotals = async (Model, wallet, fields) => {
  try {
    const filter = { _id: wallet._id };
    const set = {};
    for (const field of fields) {
      const value = wallet[field];
      if (typeof value !== "number") continue;
      const rounded = round2(value) || 0; // also turns -0 into 0
      if (rounded !== value) {
        filter[field] = value;
        set[field] = rounded;
      }
    }
    if (!Object.keys(set).length) return;
    const result = await Model.updateOne(filter, { $set: set }, { timestamps: false });
    if (result.modifiedCount) Object.assign(wallet, set);
  } catch (error) {
    console.error(`[Recharge][Payout] Could not round wallet ${wallet._id}:`, error.message);
  }
};

/**
 * Same as the Wallet post-save hook (models/Wallet.js), which atomic updates
 * skip: hand the new transaction to the credit email service. Never throws.
 */
const queueCreditEmail = async (wallet, txn) => {
  try {
    const last = wallet.transactions?.[wallet.transactions.length - 1];
    const tx = last?.reference === txn.reference ? last : txn;
    const { queueWalletEmails } = await import("./earningEmailService.js");
    await queueWalletEmails(wallet, [tx]);
  } catch (error) {
    console.error("[Recharge][Payout] Could not queue wallet email:", error.message);
  }
};

/** Credits a main Wallet once per reference. Returns true if applied now. */
const creditMainWallet = async (userId, amount, incomeField, txn) => {
  const inc = { balance: amount, totalEarned: amount, [incomeField]: amount };
  const wallet = await creditOnce(Wallet, userId, inc, txn);
  if (!wallet) return false;
  await tidyTotals(Wallet, wallet, Object.keys(inc));
  await queueCreditEmail(wallet, txn);
  return true;
};

/**
 * Pays the admin and user commission for one successful recharge.
 * Safe to call more than once, or at the same time: each credit is keyed on
 * RECHARGE_ADMIN_COMM_<id> / RECHARGE_USER_COMM_<id> and applies once.
 * Does not change the Recharge document. Throws on database errors.
 *
 * @param {object} recharge Recharge document or plain object
 * @returns {Promise<{ adminPaid: boolean, userPaid: boolean }>}
 */
export const payRechargeCommissions = async (recharge) => {
  let adminPaid = false;
  let userPaid = false;

  const adminAmount = toAmount(recharge.adminCommission);
  if (adminAmount) {
    // Sorted so racing calls always pick the same admin wallet.
    const admin = await User.findOne({ role: "admin" })
      .sort({ _id: 1 })
      .select("userId")
      .lean();
    if (admin?.userId) {
      adminPaid = await creditMainWallet(admin.userId, adminAmount, "passiveIncome", {
        type: "commission",
        amount: adminAmount,
        description: `Recharge commission from ${recharge.mobileNumber} (${recharge.operator}) - ₹${recharge.amount}`,
        status: "completed",
        reference: `RECHARGE_ADMIN_COMM_${recharge._id}`,
        incomeType: "recharge_commission",
        createdAt: new Date(),
      });
      if (adminPaid) console.log(`✅ Admin commission distributed: ₹${adminAmount}`);
    } else {
      console.warn(`[Recharge][Payout] No admin user; admin commission skipped for ${recharge._id}`);
    }
  }

  // Discount given upfront instead of a commission.
  if (recharge.discountApplied) return { adminPaid, userPaid };

  const userAmount = toAmount(recharge.userCommission);
  if (userAmount) {
    userPaid = await creditMainWallet(recharge.userId, userAmount, "activeIncome", {
      type: "commission",
      amount: userAmount,
      description: `Recharge commission from your recharge - ₹${recharge.amount} (${recharge.operator})`,
      status: "completed",
      reference: `RECHARGE_USER_COMM_${recharge._id}`,
      incomeType: "recharge_commission",
      createdAt: new Date(),
    });
    if (userPaid) console.log(`✅ User commission distributed: ₹${userAmount}`);
  }

  return { adminPaid, userPaid };
};

/**
 * Grants the 10% coin bonus for one successful recharge.
 * Safe to call more than once, or at the same time: keyed on
 * RECHARGE_BONUS_<id>, applies once. Does not change the Recharge document.
 * Throws on database errors.
 *
 * @param {object} recharge Recharge document or plain object
 * @returns {Promise<{ granted: boolean, coins: number }>} coins = bonus size
 */
export const grantRechargeCoinBonus = async (recharge) => {
  // 10% of the recharge in coins: 100 coins = ₹1.
  const amount = Number(recharge.amount) || 0;
  const bonusRupees = Math.round(amount * 0.1 * 100) / 100;
  const coins = Math.round(bonusRupees * 100);
  if (!Number.isFinite(coins) || coins <= 0) return { granted: false, coins: 0 };

  // Same skips as before: only successful recharges, and not if the
  // recharge already records the bonus.
  if (recharge.status !== "success" || recharge.rechargeBonusGranted) {
    return { granted: false, coins };
  }

  const rechargeId = String(recharge._id);
  // Same transaction and totals as CoinWallet.addCoins("recharge_bonus", ...).
  const wallet = await creditOnce(
    CoinWallet,
    recharge.userId,
    { balance: coins, totalEarned: coins, __v: 1 },
    {
      type: "recharge_bonus",
      amount: coins,
      metadata: {
        rechargeAmountRupees: amount,
        bonusPercent: 10,
        bonusValueRupees: bonusRupees,
        equivalentRupeesLabel: `10% of ₹${amount} = ₹${bonusRupees} (${coins} coins at 100 coins/₹1)`,
        rechargeId,
        mobileNumber: recharge.mobileNumber,
        operator: recharge.operator,
        rechargeType: recharge.rechargeType,
      },
      reference: `RECHARGE_BONUS_${rechargeId}`,
      status: "completed",
      createdAt: new Date(),
    }
  );

  if (wallet) {
    console.log(
      `[Recharge][CoinBonus] +${coins} coins (₹${bonusRupees}) for user ${recharge.userId} recharge ${rechargeId} (₹${amount})`
    );
  }
  return { granted: Boolean(wallet), coins };
};
