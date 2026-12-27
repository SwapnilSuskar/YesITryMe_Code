// Razorpay reconcile job (called every minute by a scheduler through
// GET/POST /api/razorpay/cron/reconcile). It is the safety net for every
// case where the user's browser and the webhook both failed:
//   (a) paid, or fulfilling with an expired lease  -> run fulfillment again
//   (b) created, older than a minute               -> ask Razorpay; settle a captured/authorized payment
//   (c) created, older than createdOrderMaxAgeMs   -> one last check, then mark expired
// One run at a time across all instances (JobLock "razorpay-reconcile"), and a
// time budget so the request finishes well inside the function time limit.

import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import JobLock from "../../models/JobLock.js";
import RazorpayPayment from "../../models/RazorpayPayment.js";
import { getRazorpaySettings } from "../../config/razorpay.js";
import { fulfillRazorpayPayment, syncOrderWithRazorpay } from "./paymentService.js";

const LOCK_ID = "razorpay-reconcile";
const LOCK_SLACK_MS = 60 * 1000;

// Give the checkout / webhook a minute to settle a new order themselves.
const MIN_CREATED_AGE_MS = 60 * 1000;
// Orders older than an hour are checked less often.
const OLD_ORDER_MS = 60 * 60 * 1000;
const SLOW_CHECK_INTERVAL_MS = 15 * 60 * 1000;

// Do not start work with less than this left in the budget.
const MIN_FULFILL_REMAINING_MS = 2000;
const MIN_CHECK_REMAINING_MS = 1500;

const log = (...args) => console.log("[Razorpay][Reconcile]", ...args);
const logError = (...args) => console.error("[Razorpay][Reconcile]", ...args);

const toCount = (value, fallback) => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

// ---------------------------------------------------------------------------
// Global lock (same pattern as the recharge reconciler, own lock id)
// ---------------------------------------------------------------------------

// Returns the owner id, or null when another run holds the lock.
const acquireLock = async (ttlMs) => {
  const now = new Date();
  const owner = `${process.pid}-${randomUUID()}`;
  try {
    const lock = await JobLock.findOneAndUpdate(
      { _id: LOCK_ID, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] },
      { $set: { lockedUntil: new Date(now.getTime() + ttlMs), owner } },
      { upsert: true, new: true }
    );
    return lock?.owner === owner ? owner : null;
  } catch (error) {
    // No free lock matched, so the upsert hit the existing (held) one.
    if (error?.code === 11000) return null;
    throw error;
  }
};

const releaseLock = async (owner) => {
  try {
    await JobLock.updateOne({ _id: LOCK_ID, owner }, { $set: { lockedUntil: null } });
  } catch (error) {
    logError("Could not release the lock:", error.message);
  }
};

// Claim one provider check of an unpaid order (compare-and-set on
// lastProviderCheckAt), so concurrent status checks don't double up.
const claimProviderCheck = (item, now) =>
  RazorpayPayment.findOneAndUpdate(
    { _id: item._id, status: "created", lastProviderCheckAt: item.lastProviderCheckAt ?? null },
    { $set: { lastProviderCheckAt: now }, $inc: { providerCheckCount: 1 } },
    { new: true, lean: true, timestamps: false }
  );

/**
 * One reconcile run.
 * @param {{ limit?: number, budgetMs?: number }} [opts] defaults from settings
 * @returns {Promise<{ ran: boolean, reason?: string, fulfilled: number, settled: number,
 *   expired: number, checked: number, errors: number, durationMs: number }>}
 */
export const reconcileRazorpayPayments = async (opts = {}) => {
  const startedAt = Date.now();
  const settings = getRazorpaySettings();
  const limit = toCount(opts.limit, settings.reconcileLimit);
  const budgetMs = toCount(opts.budgetMs, settings.reconcileBudgetMs);
  const deadline = startedAt + budgetMs;
  const timeLeft = () => deadline - Date.now();

  const summary = { ran: false, fulfilled: 0, settled: 0, expired: 0, checked: 0, errors: 0, durationMs: 0 };
  const done = (extra = {}) => ({ ...summary, ...extra, durationMs: Date.now() - startedAt });

  if (mongoose.connection.readyState !== 1) return done({ reason: "db_unavailable" });

  const owner = await acquireLock(budgetMs + LOCK_SLACK_MS);
  if (!owner) return done({ reason: "locked" });
  summary.ran = true;

  try {
    // (a) Paid but not delivered: run (or resume) fulfillment. Needs no API keys.
    try {
      const now = new Date();
      const pending = await RazorpayPayment.find({
        $or: [
          { status: "paid" },
          { status: "fulfilling", fulfillmentLeaseUntil: { $lt: now } },
          { status: "fulfilling", fulfillmentLeaseUntil: null },
        ],
      })
        .sort({ updatedAt: 1 })
        .limit(limit)
        .select("_id razorpayOrderId purpose status")
        .lean();

      for (const item of pending) {
        if (timeLeft() < MIN_FULFILL_REMAINING_MS) break;
        try {
          const after = await fulfillRazorpayPayment(item._id);
          if (after?.status === "fulfilled") summary.fulfilled += 1;
          else if (after?.status === "paid") summary.errors += 1; // failed; retried next run
        } catch (error) {
          summary.errors += 1;
          logError(`Fulfillment of ${item.razorpayOrderId} failed:`, error?.message || error);
        }
      }
    } catch (error) {
      summary.errors += 1;
      logError("Fulfillment sweep failed:", error?.message || error);
    }

    if (!settings.configured) return done({ reason: "not_configured" });

    // (b) Unpaid orders: ask Razorpay whether a payment arrived that we missed.
    try {
      const nowMs = Date.now();
      const oneHourAgo = new Date(nowMs - OLD_ORDER_MS);
      const pending = await RazorpayPayment.find({
        status: "created",
        createdAt: {
          $lt: new Date(nowMs - MIN_CREATED_AGE_MS),
          $gte: new Date(nowMs - settings.createdOrderMaxAgeMs),
        },
        $or: [
          { lastProviderCheckAt: null },
          {
            createdAt: { $gte: oneHourAgo },
            lastProviderCheckAt: { $lt: new Date(nowMs - settings.providerCheckIntervalMs) },
          },
          {
            createdAt: { $lt: oneHourAgo },
            lastProviderCheckAt: {
              $lt: new Date(nowMs - Math.max(settings.providerCheckIntervalMs, SLOW_CHECK_INTERVAL_MS)),
            },
          },
        ],
      })
        .sort({ lastProviderCheckAt: 1, createdAt: 1 })
        .limit(limit)
        .lean();

      for (const item of pending) {
        if (timeLeft() < MIN_CHECK_REMAINING_MS) break;
        try {
          const claimed = await claimProviderCheck(item, new Date());
          if (!claimed) continue;
          summary.checked += 1;
          const { found, record } = await syncOrderWithRazorpay(claimed, {
            source: "reconcile",
            deadlineAt: deadline,
          });
          if (found && record?.status !== "created") {
            summary.settled += 1;
            if (record?.status === "fulfilled") summary.fulfilled += 1;
          }
        } catch (error) {
          summary.errors += 1;
          logError(`Check of ${item.razorpayOrderId} failed:`, error?.message || error);
        }
      }
    } catch (error) {
      summary.errors += 1;
      logError("Unpaid-order sweep failed:", error?.message || error);
    }

    // (c) Old unpaid orders: one last check, then mark expired.
    try {
      const expireBefore = new Date(Date.now() - settings.createdOrderMaxAgeMs);
      const stale = await RazorpayPayment.find({ status: "created", createdAt: { $lt: expireBefore } })
        .sort({ createdAt: 1 })
        .limit(limit)
        .lean();

      for (const item of stale) {
        if (timeLeft() < MIN_CHECK_REMAINING_MS) break;
        try {
          const claimed = await claimProviderCheck(item, new Date());
          if (!claimed) continue;
          summary.checked += 1;
          const { found, record } = await syncOrderWithRazorpay(claimed, {
            source: "reconcile",
            deadlineAt: deadline,
          });
          if (found && record?.status !== "created") {
            summary.settled += 1;
            if (record?.status === "fulfilled") summary.fulfilled += 1;
            continue;
          }
          if (found) continue; // a payment exists but is not settled yet: never expire it
          const result = await RazorpayPayment.updateOne(
            { _id: item._id, status: "created", razorpayPaymentId: null },
            { $set: { status: "expired" } }
          );
          if (result.modifiedCount) {
            summary.expired += 1;
            log(`Order ${item.razorpayOrderId} (${item.purpose}) expired unpaid`);
          }
        } catch (error) {
          summary.errors += 1;
          logError(`Expiry check of ${item.razorpayOrderId} failed:`, error?.message || error);
        }
      }
    } catch (error) {
      summary.errors += 1;
      logError("Expiry sweep failed:", error?.message || error);
    }
  } finally {
    await releaseLock(owner);
  }

  const result = done();
  if (result.fulfilled || result.settled || result.expired || result.errors) {
    log(
      `Run: fulfilled ${result.fulfilled}, settled ${result.settled}, expired ${result.expired}, ` +
        `checked ${result.checked}, errors ${result.errors}, ${result.durationMs}ms`
    );
  }
  return result;
};
