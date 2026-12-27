import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import JobLock from "../models/JobLock.js";
import Recharge from "../models/Recharge.js";
import {
  OPEN_RECHARGE_STATUSES,
  settleFailedRecharge,
  settleSuccessfulRecharge,
} from "./rechargeLifecycleService.js";

// One scheduled job resolves open recharges and finishes interrupted
// settlements. It replaces the old per-process setInterval poller.
// This file never talks to the provider: status checks go through the
// checkStatus callback the controller passes in.

/**
 * Callback the controller provides (this file never talks to the provider):
 *
 *   checkStatus(recharge, { timeoutMs }) -> Promise<{ outcome }>
 *     Calls the provider status endpoint once for this recharge and records
 *     the result through the lifecycle functions (status phase).
 *     outcome: "success" | "failed" | "pending" | "unknown".
 *     Never throws for provider/network problems (returns "unknown").
 *
 * @typedef {(recharge: object, opts: { timeoutMs: number }) => Promise<{ outcome: string }>} CheckStatusFn
 */

const readMsEnv = (name, fallback) => {
  const value = parseInt(process.env[name] || "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

const toCount = (value, fallback) => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const LOCK_ID = "recharge-reconcile";
const LOCK_SLACK_MS = 60 * 1000;

// Status sweep: young recharges every CHECK_INTERVAL_MS, those older than
// an hour at most every SLOW_CHECK_INTERVAL_MS.
const CHECK_INTERVAL_MS = readMsEnv("RECHARGE_STATUS_CHECK_INTERVAL_MS", 45 * 1000);
const OLD_RECHARGE_MS = 60 * 60 * 1000;
const SLOW_CHECK_INTERVAL_MS = Math.max(5 * 60 * 1000, CHECK_INTERVAL_MS);
// Open longer than this: flag for a person to look at.
const REVIEW_AFTER_MS = readMsEnv("RECHARGE_REVIEW_AFTER_MS", 6 * 60 * 60 * 1000);

const NEW_PENDING_GRACE_MS = 60 * 1000;

const CONCURRENCY = 5;
const MIN_CHECK_TIMEOUT_MS = 1000;
const MAX_CHECK_TIMEOUT_MS = 8000;
const CHECK_RESERVE_MS = 500;
// How long past timeoutMs we wait for a checkStatus that ignores it.
const CHECK_GRACE_MS = 250;

// Settlement sweep: give the request that finalized the recharge time to
// settle it itself, then retry at most once a minute, 20 times.
const SETTLE_AFTER_MS = 2 * 60 * 1000;
const SETTLE_RETRY_MS = 60 * 1000;
const MAX_SETTLE_ATTEMPTS = 20;
const SETTLE_BATCH = 25;
const REVIEW_BATCH = 50;

const FINAL_TO_SETTLE = ["success", "failed"];
const OUTCOMES = ["success", "failed", "pending", "unknown"];
const TIMED_OUT = Symbol("timed out");

const log = (...args) => console.log("[Recharge][Reconcile]", ...args);
const logError = (...args) => console.error("[Recharge][Reconcile]", ...args);

// When the recharge was sent (or paid, or created).
const AGE_REF = {
  $ifNull: ["$rechargeInitiatedAt", { $ifNull: ["$paymentCompletedAt", "$createdAt"] }],
};

// ---------------------------------------------------------------------------
// Global lock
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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Runs worker over items, `size` at a time, starting a new item only while
// canStart() is true. A failing item is logged and skipped.
const runPool = async (items, size, canStart, worker) => {
  let next = 0;
  const lane = async () => {
    while (next < items.length && canStart()) {
      const item = items[next++];
      try {
        await worker(item);
      } catch (error) {
        logError(`Recharge ${item?._id} skipped:`, error?.message || error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, lane));
};

// Sets needsReview once; logs only the first time.
const flagForReview = async (rechargeId, why) => {
  const result = await Recharge.updateOne(
    { _id: rechargeId, needsReview: { $ne: true } },
    { $set: { needsReview: true } },
    { timestamps: false }
  );
  if (result.modifiedCount) logError(`Recharge ${rechargeId} needs review: ${why}`);
};

const flagAll = async (filter, why) => {
  const ids = await Recharge.find({ ...filter, needsReview: { $ne: true } })
    .select("_id")
    .limit(REVIEW_BATCH)
    .lean();
  for (const { _id } of ids) await flagForReview(_id, why);
};

// ---------------------------------------------------------------------------
// Status checks
// ---------------------------------------------------------------------------

// Open, no active provider lease, and not checked within intervalMs. With
// slowForOld, recharges older than an hour wait SLOW_CHECK_INTERVAL_MS.
const checkableFilter = (now, intervalMs, slowForOld) => {
  const t = now.getTime();
  const due = slowForOld
    ? [
        { lastStatusCheckAt: null },
        { lastStatusCheckAt: { $lt: new Date(t - Math.max(SLOW_CHECK_INTERVAL_MS, intervalMs)) } },
        {
          lastStatusCheckAt: { $lt: new Date(t - intervalMs) },
          $expr: { $gt: [AGE_REF, new Date(t - OLD_RECHARGE_MS)] },
        },
      ]
    : [{ lastStatusCheckAt: null }, { lastStatusCheckAt: { $lt: new Date(t - intervalMs) } }];
  return {
    status: { $in: OPEN_RECHARGE_STATUSES },
    // Only recharges made by the new flow. Older open ones may already have
    // been handled by hand (e.g. an admin refund), so they are only flagged
    // for review, never refunded or paid automatically.
    lifecycleVersion: { $gte: 2 },
    $and: [
      { $or: [{ providerLeaseUntil: null }, { providerLeaseUntil: { $lte: now } }] },
      // A brand-new "pending" recharge may be just about to take its provider
      // lease; give initiateRecharge a minute before checking it.
      { $or: [{ status: { $ne: "pending" } }, { createdAt: { $lt: new Date(t - NEW_PENDING_GRACE_MS) } }] },
      { $or: due },
    ],
  };
};

// Claims one status check. Returns the recharge, or null if it isn't
// checkable now (someone else just claimed it, it's final, or leased).
const claimStatusCheck = (rechargeId, intervalMs, slowForOld) => {
  const now = new Date();
  return Recharge.findOneAndUpdate(
    { _id: rechargeId, ...checkableFilter(now, intervalMs, slowForOld) },
    { $set: { lastStatusCheckAt: now }, $inc: { statusCheckCount: 1 } },
    { new: true, timestamps: false }
  );
};

// Calls checkStatus without waiting much past timeoutMs. Never throws.
const runCheck = async (recharge, checkStatus, timeoutMs) => {
  const check = Promise.resolve()
    .then(() => checkStatus(recharge, { timeoutMs }))
    .catch((error) => {
      logError(`Status check failed for ${recharge._id}:`, error?.message || error);
      return { outcome: "unknown" };
    });
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs + CHECK_GRACE_MS);
  });
  const result = await Promise.race([check, timeout]);
  clearTimeout(timer);
  if (result === TIMED_OUT) {
    logError(`Status check for ${recharge._id} still running after ${timeoutMs}ms; moving on`);
    return "unknown";
  }
  return OUTCOMES.includes(result?.outcome) ? result.outcome : "unknown";
};

const statusSweep = async ({ checkStatus, limit, deadline, outcomes }) => {
  if (!limit) return 0;
  const candidates = await Recharge.find(checkableFilter(new Date(), CHECK_INTERVAL_MS, true))
    .sort({ lastStatusCheckAt: 1, createdAt: 1 })
    .limit(limit)
    .select("_id")
    .lean();

  let checked = 0;
  const left = () => deadline - Date.now();
  await runPool(candidates, CONCURRENCY, () => left() >= MIN_CHECK_TIMEOUT_MS, async ({ _id }) => {
    const recharge = await claimStatusCheck(_id, CHECK_INTERVAL_MS, true);
    if (!recharge) return;
    checked += 1;
    const timeoutMs = clamp(left() - CHECK_RESERVE_MS, MIN_CHECK_TIMEOUT_MS, MAX_CHECK_TIMEOUT_MS);
    outcomes[await runCheck(recharge, checkStatus, timeoutMs)] += 1;
  });
  return checked;
};

// ---------------------------------------------------------------------------
// Settlement retries
// ---------------------------------------------------------------------------

// Final, settlement started over 2 min ago but not done, under the attempt
// cap, and not tried in the last minute. Recharges finalized by the old code
// have no settlementStartedAt, so they never match.
const settleFilter = (t) => ({
  status: { $in: FINAL_TO_SETTLE },
  settledAt: null,
  settlementStartedAt: { $lt: new Date(t - SETTLE_AFTER_MS) },
  settleAttempts: { $not: { $gte: MAX_SETTLE_ATTEMPTS } },
  $or: [
    { lastSettleAttemptAt: null },
    { lastSettleAttemptAt: { $lt: new Date(t - SETTLE_RETRY_MS) } },
  ],
});

const settleSweep = async (canStart) => {
  const candidates = await Recharge.find(settleFilter(Date.now()))
    .sort({ lastSettleAttemptAt: 1, settlementStartedAt: 1 })
    .limit(SETTLE_BATCH)
    .select("_id")
    .lean();

  let settled = 0;
  await runPool(candidates, CONCURRENCY, canStart, async ({ _id }) => {
    const claimed = await Recharge.updateOne(
      { _id, ...settleFilter(Date.now()) },
      { $set: { lastSettleAttemptAt: new Date() }, $inc: { settleAttempts: 1 } },
      { timestamps: false }
    );
    if (!claimed.modifiedCount) return;

    const recharge = await Recharge.findById(_id);
    if (recharge?.status === "success") await settleSuccessfulRecharge(recharge);
    else if (recharge?.status === "failed") await settleFailedRecharge(recharge);
    else return;

    if (await Recharge.exists({ _id, settledAt: { $ne: null } })) {
      settled += 1;
      log(`Finished settlement of ${recharge.status} recharge ${_id}`);
    }
  });

  // Out of attempts and still not settled (also catches runs that died).
  await flagAll(
    {
      status: { $in: FINAL_TO_SETTLE },
      settledAt: null,
      settlementStartedAt: { $ne: null },
      settleAttempts: { $gte: MAX_SETTLE_ATTEMPTS },
    },
    `settlement not done after ${MAX_SETTLE_ATTEMPTS} attempts`
  );
  return settled;
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * One run of the scheduled job. Safe to call from several places at once
 * (Vercel cron, an external pinger, an optional in-process timer): a global
 * lock lets only one run work at a time.
 *
 * 1. Settlement sweep: finishes success/failed recharges whose payout or
 *    refund was interrupted (settlementStartedAt set, settledAt missing).
 * 2. Status sweep: checks open recharges (no active provider lease), least
 *    recently checked first, each claimed so no other caller checks it at
 *    the same time.
 *
 * @param {object} opts
 * @param {CheckStatusFn} opts.checkStatus
 * @param {number} [opts.limit=25]      max recharges to status-check this run
 * @param {number} [opts.budgetMs=8000] stop starting new work after this long
 * @returns {Promise<{ ran: boolean, reason?: string, settled: number,
 *   checked: number, outcomes: Record<string, number>, durationMs: number }>}
 *   ran=false (reason "locked") when another run holds the lock.
 */
export const reconcileRecharges = async (opts = {}) => {
  const { checkStatus } = opts;
  if (typeof checkStatus !== "function") {
    throw new TypeError("reconcileRecharges needs a checkStatus function");
  }
  const limit = toCount(opts.limit ?? 25, 25);
  const budgetMs = toCount(opts.budgetMs ?? 8000, 8000);
  const startedAt = Date.now();
  const deadline = startedAt + budgetMs;
  const outcomes = Object.fromEntries(OUTCOMES.map((o) => [o, 0]));
  const summary = (extra) => ({
    settled: 0,
    checked: 0,
    ...extra,
    outcomes,
    durationMs: Date.now() - startedAt,
  });

  const owner = await acquireLock(budgetMs + LOCK_SLACK_MS);
  if (!owner) return summary({ ran: false, reason: "locked" });

  let settled = 0;
  let checked = 0;
  try {
    try {
      settled = await settleSweep(() => Date.now() < deadline);
    } catch (error) {
      logError("Settlement sweep failed:", error.message);
    }
    try {
      await flagAll(
        {
          status: { $in: OPEN_RECHARGE_STATUSES },
          $expr: { $lt: [AGE_REF, new Date(Date.now() - REVIEW_AFTER_MS)] },
        },
        `still open after ${Math.round(REVIEW_AFTER_MS / 60000)} min`
      );
    } catch (error) {
      logError("Review check failed:", error.message);
    }
    try {
      checked = await statusSweep({ checkStatus, limit, deadline, outcomes });
    } catch (error) {
      logError("Status sweep failed:", error.message);
    }
  } finally {
    await releaseLock(owner);
  }

  const result = summary({ ran: true, settled, checked });
  if (settled || checked) {
    log(
      `settled ${settled}, checked ${checked} ${JSON.stringify(outcomes)} in ${result.durationMs}ms`
    );
  }
  return result;
};

/**
 * Checks one recharge now, if allowed, and returns its fresh state.
 * Used by GET /status so a user waiting on the result page gets an answer
 * without waiting for the job. Does nothing (just re-reads) when the
 * recharge isn't open, its provider lease is active, or it was checked less
 * than minIntervalMs ago.
 *
 * @param {string|object} rechargeId
 * @param {object} opts
 * @param {CheckStatusFn} opts.checkStatus
 * @param {number} [opts.minIntervalMs=10000]
 * @param {number} [opts.timeoutMs=8000]
 * @returns {Promise<object|null>} fresh Recharge document (null if missing)
 */
export const reconcileOneRecharge = async (rechargeId, opts = {}) => {
  const { checkStatus } = opts;
  if (typeof checkStatus !== "function") {
    throw new TypeError("reconcileOneRecharge needs a checkStatus function");
  }
  const id = rechargeId?._id ?? rechargeId;
  if (!mongoose.isObjectIdOrHexString(id)) return null;

  const minIntervalMs = toCount(opts.minIntervalMs ?? 10000, 10000);
  const timeoutMs = Math.max(1, toCount(opts.timeoutMs ?? 8000, 8000));
  const recharge = await claimStatusCheck(id, minIntervalMs, false);
  if (recharge) await runCheck(recharge, checkStatus, timeoutMs);
  return Recharge.findById(id);
};
