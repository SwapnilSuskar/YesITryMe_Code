// Razorpay payment core: create orders, verify/settle payments, run fulfillment.
//
// This file knows nothing about packages, wallets or shop orders: each purpose
// has a handler (./handlers/*, see ./contract.js) that prepares the order and
// delivers what was paid for.
//
// Safety rules implemented here:
// - A payment is accepted only after Razorpay itself says it is captured (we
//   capture authorized payments), for the right order, amount and currency.
// - Every status change is a conditional update on the expected current status,
//   so concurrent webhook / checkout / status-check / cron runs cannot double-act.
// - Only one fulfillment runs at a time (lease). A crashed or timed-out run's
//   lease expires and another run resumes it. After maxFulfillAttempts the
//   payment goes to admin review.
// - A failing fulfillment never turns into an error for the paying user: the
//   payment goes back to "paid" and is retried (status check / reconcile cron).
// - Request paths keep a time budget so they finish well inside Vercel's ~10s.
//
// The purpose handlers are loaded lazily (dynamic import) so that a problem in
// a handler module can never stop the rest of the server from booting.

import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import RazorpayPayment, { RAZORPAY_PAYMENT_STATUSES } from "../../models/RazorpayPayment.js";
import User from "../../models/User.js";
import JobLock from "../../models/JobLock.js";
import {
  getRazorpaySettings,
  isPurposeEnabledForUser,
  RAZORPAY_PURPOSES,
  RAZORPAY_PURPOSE_CODES,
} from "../../config/razorpay.js";
import { RazorpayFlowError, paiseToInr } from "./contract.js";
import {
  capturePayment,
  createOrder,
  fetchOrderPayments,
  fetchPayment,
  isAlreadyCapturedError,
} from "./api.js";
import { verifyCheckoutSignature, verifyWebhookSignature } from "./signature.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ORDER_ID_RE = /^order_[A-Za-z0-9]{1,40}$/;
const PAYMENT_ID_RE = /^pay_[A-Za-z0-9]{1,40}$/;
const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

// Time budget of one request path (verify, status refresh, webhook, admin check).
const REQUEST_BUDGET_MS = 6500;
// Do not start a Razorpay API call with less time than this left.
const MIN_API_REMAINING_MS = 1200;
// Time kept back after a Razorpay API call for the database work that follows.
const API_RESERVE_MS = 700;
// Do not start a fulfillment inside a request with less time than this left
// (it stays "paid" and the next status check / cron run does it).
const MIN_FULFILL_REMAINING_MS = 3000;
// A user's "refresh" status check talks to Razorpay at most this often per payment.
const STATUS_REFRESH_MIN_GAP_MS = 5000;

// Only ONE fulfillment runs at a time across all server instances (JobLock below).
// Why: the commission code that the handlers reuse (referralService,
// distributeSuperPackageCommissions, productOrderCommissionService) credits
// wallets with read-modify-save (Wallet.findOne -> balance += x -> save()).
// Two fulfillments that credit the same wallet at the same time lose one of
// the balance updates, and in an MLM every purchase credits the same top-of-tree
// sponsors and the admin wallet. The manual flow is serialised by an admin
// clicking one approval at a time; online payments are not, so we serialise
// them here. The lock also stops a second run of the SAME payment if a run ever
// outlives its fulfillment lease.
const FULFILLMENT_LOCK_ID = "razorpay-fulfillment";
// The lock expires on its own if its holder dies (e.g. a killed function).
// Never shorter than this, whatever RAZORPAY_FULFILL_LEASE_MS says.
const FULFILLMENT_LOCK_MIN_TTL_MS = 60 * 1000;
// Longest a caller waits for the lock; after that the payment stays "paid"
// and the next status check / cron run fulfils it.
const FULFILLMENT_LOCK_MAX_WAIT_MS = 2500;
const FULFILLMENT_LOCK_POLL_MS = 120;

const FINAL_STATUSES = ["fulfilled", "needs_review", "resolved"];
const PAID_VIA = ["checkout", "webhook", "reconcile", "status_check", "admin_check"];
const SETTLE_EVENTS = ["payment.captured", "payment.authorized", "order.paid"];
const MAX_NOTES = 15; // Razorpay limit on order notes

/** User-facing message per status. Internal details are never shown to users. */
export const RAZORPAY_STATUS_MESSAGES = Object.freeze({
  created: "Waiting for payment.",
  paid: "Payment received. Finishing your order…",
  fulfilling: "Payment received. Finishing your order…",
  fulfilled: "Payment successful.",
  needs_review:
    "Payment received. Our team is checking it and will update you shortly — no need to pay again.",
  expired: "This payment link expired. Please start again.",
  resolved: "This payment was resolved by our support team.",
});

const DISABLED_MESSAGE =
  "Online payment is not available right now. Please use the manual payment option.";

const PURPOSE_LABELS = {
  package: "Package purchase",
  super_package: "Super package purchase",
  wallet_topup: "Smart Wallet top-up",
  product_order: "Product order",
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const log = (...args) => console.log("[Razorpay]", ...args);
const logError = (...args) => console.error("[Razorpay]", ...args);

const describe = (record) =>
  `${record?.razorpayOrderId || record?._id || "?"} (${record?.purpose || "?"})`;

const errorText = (err, max = 500) => String(err?.message || err || "Unknown error").slice(0, max);

const formatInr = (paise) => `Rs ${paiseToInr(paise).toFixed(2)}`;

const formatEntityAmount = (entity) => {
  const amount = Number(entity?.amount);
  const currency = String(entity?.currency || "?");
  return Number.isFinite(amount) ? `${(amount / 100).toFixed(2)} ${currency}` : `? ${currency}`;
};

const toPlainJson = (value) => {
  if (value === undefined || value === null) return null;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return null;
  }
};

const cleanString = (value) => (typeof value === "string" ? value.trim() : "");

const isMongoDuplicate = (err) => err?.code === 11000;

const disabledError = () => new RazorpayFlowError(503, DISABLED_MESSAGE, "RAZORPAY_DISABLED");
const notFoundError = () => new RazorpayFlowError(404, "Payment not found.", "NOT_FOUND");

const loadRecord = (id) => RazorpayPayment.findById(id).lean();

const deadlineFrom = (deadlineAt) =>
  Number.isFinite(deadlineAt) ? deadlineAt : Date.now() + REQUEST_BUDGET_MS;

// Timeout for the next Razorpay call within the deadline. Throws a 503
// TRY_AGAIN error when there is not enough time left to make a call at all.
const apiTimeout = (deadline, settings) => {
  const remaining = deadline - Date.now();
  if (remaining < MIN_API_REMAINING_MS) {
    throw new RazorpayFlowError(
      503,
      "Still confirming your payment. Please check again in a moment.",
      "TRY_AGAIN"
    );
  }
  return Math.min(settings.apiTimeoutMs, remaining - API_RESERVE_MS);
};

const leaseIsActive = (record, now = Date.now()) =>
  record?.status === "fulfilling" &&
  record.fulfillmentLeaseUntil &&
  new Date(record.fulfillmentLeaseUntil).getTime() > now;

// Same condition as the claim in fulfillRazorpayPayment (used to skip the lock).
const isClaimable = (record, now = Date.now()) =>
  record?.status === "paid" || (record?.status === "fulfilling" && !leaseIsActive(record, now));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Returns the owner id when acquired, or null when another fulfillment holds it.
const tryAcquireFulfillmentLock = async (ttlMs) => {
  const now = new Date();
  const owner = `${process.pid}-${randomUUID()}`;
  try {
    const lock = await JobLock.findOneAndUpdate(
      { _id: FULFILLMENT_LOCK_ID, $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }] },
      { $set: { lockedUntil: new Date(now.getTime() + ttlMs), owner } },
      { upsert: true, new: true, lean: true }
    );
    return lock?.owner === owner ? owner : null;
  } catch (err) {
    // No free lock matched, so the upsert hit the existing (held) one.
    if (isMongoDuplicate(err)) return null;
    throw err;
  }
};

const acquireFulfillmentLock = async (settings, waitMs) => {
  const ttlMs = Math.max(settings.fulfillLeaseMs, FULFILLMENT_LOCK_MIN_TTL_MS);
  const wait = Number.isFinite(waitMs)
    ? Math.max(0, Math.min(waitMs, FULFILLMENT_LOCK_MAX_WAIT_MS))
    : FULFILLMENT_LOCK_MAX_WAIT_MS;
  const giveUpAt = Date.now() + wait;
  for (;;) {
    const owner = await tryAcquireFulfillmentLock(ttlMs);
    if (owner) return owner;
    if (Date.now() + FULFILLMENT_LOCK_POLL_MS > giveUpAt) return null;
    await sleep(FULFILLMENT_LOCK_POLL_MS + Math.floor(Math.random() * 40));
  }
};

const releaseFulfillmentLock = async (owner) => {
  try {
    await JobLock.updateOne({ _id: FULFILLMENT_LOCK_ID, owner }, { $set: { lockedUntil: null } });
  } catch (err) {
    logError("Could not release the fulfillment lock (it expires on its own):", errorText(err));
  }
};

const failureText = (entity) =>
  String(
    entity?.error_description || entity?.error_reason || entity?.error_code || "Payment failed"
  ).slice(0, 300);

// Plain object of the user without the password (req.user is a Mongoose document).
const toPlainUser = (user) => {
  const plain = typeof user?.toObject === "function" ? user.toObject() : { ...(user || {}) };
  delete plain.password;
  return plain;
};

let handlersModulePromise = null;
const loadPurposeHandler = async (purpose) => {
  if (!handlersModulePromise) {
    handlersModulePromise = import("./handlers/index.js").catch((err) => {
      handlersModulePromise = null;
      throw err;
    });
  }
  const mod = await handlersModulePromise;
  return mod.getPurposeHandler(purpose);
};

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

/**
 * What a user may see about a payment. Never includes reviewReason, lastError,
 * steps, warnings, snapshot or extraPayments.
 */
export const toStatusView = (record) => {
  if (!record) return null;
  const status = String(record.status || "");
  return {
    orderId: record.razorpayOrderId,
    purpose: record.purpose,
    status,
    amount: record.amount,
    amountInr: paiseToInr(record.amount),
    currency: record.currency || "INR",
    paymentId: record.razorpayPaymentId || null,
    paidAt: record.paidAt || null,
    fulfilledAt: record.fulfilledAt || null,
    result: record.fulfillmentResult ?? null,
    message: RAZORPAY_STATUS_MESSAGES[status] || "",
  };
};

// Adds `user: { userId, firstName, lastName, email, mobile } | null` (admin views).
const attachUsers = async (records) => {
  const list = (Array.isArray(records) ? records : [records]).filter(Boolean);
  const ids = [...new Set(list.map((r) => r.userId).filter(Boolean))];
  const users = ids.length
    ? await User.find({ userId: { $in: ids } })
        .select("userId firstName lastName email mobile -_id")
        .lean()
    : [];
  const byId = new Map(users.map((u) => [u.userId, u]));
  const out = list.map((r) => ({ ...r, user: byId.get(r.userId) || null }));
  return Array.isArray(records) ? out : out[0] || null;
};

// ---------------------------------------------------------------------------
// Create order
// ---------------------------------------------------------------------------

const buildReceipt = (purpose, userId) => {
  const code = RAZORPAY_PURPOSE_CODES[purpose] || "PAY";
  const stamp = Date.now().toString(36);
  const safeUser = String(userId || "").replace(/[^A-Za-z0-9]/g, "") || "user";
  const room = Math.max(1, 40 - code.length - stamp.length - 2);
  return `${code}_${safeUser.slice(-room)}_${stamp}`.slice(0, 40);
};

const buildNotes = ({ purpose, userId, referenceId, extra }) => {
  const base = { purpose, userId: String(userId), referenceId: referenceId || "", app: "yesitryme" };
  const notes = { ...base };
  if (extra && typeof extra === "object") {
    for (const [key, value] of Object.entries(extra)) {
      if (Object.keys(notes).length >= MAX_NOTES) break;
      const k = String(key).slice(0, 40);
      if (!k || Object.prototype.hasOwnProperty.call(base, k)) continue; // core keys cannot be overridden
      if (value === undefined || value === null || typeof value === "object") continue;
      notes[k] = String(value).slice(0, 256);
    }
  }
  return notes;
};

/**
 * Start an online payment: validate, then create (or reuse) a Razorpay order.
 * @param {{ user: object, purpose: string, body: object }} input  user = req.user
 * @returns {Promise<{ orderId: string, keyId: string, amount: number, currency: string, name: string,
 *   description: string, prefill: { name: string, email: string, contact: string },
 *   notes: Object<string,string>, purpose: string, reused: boolean }>}
 * @throws {RazorpayFlowError} 503 RAZORPAY_DISABLED / 400 / 403 / 404 / 409 / 502
 */
export const createCheckoutOrder = async ({ user, purpose, body } = {}) => {
  const deadline = Date.now() + REQUEST_BUDGET_MS;
  const settings = getRazorpaySettings();
  const userId = String(user?.userId || "");

  // 1. Feature switch, purpose and allowlist
  if (!settings.enabled) throw disabledError();
  if (typeof purpose !== "string" || !RAZORPAY_PURPOSES.includes(purpose)) {
    throw new RazorpayFlowError(400, "Unknown payment type.", "INVALID_PURPOSE");
  }
  if (!isPurposeEnabledForUser(purpose, userId, settings)) throw disabledError();

  // 2. Account
  if (!user || !userId) {
    throw new RazorpayFlowError(403, "Please log in again to pay.", "ACCOUNT_NOT_ALLOWED");
  }
  if (user.status === "blocked" || user.isActive === false) {
    throw new RazorpayFlowError(
      403,
      "Your account is not active. Please contact support.",
      "ACCOUNT_NOT_ALLOWED"
    );
  }

  // 3. Purpose handler: validates and prices the item from the database
  let handler;
  try {
    handler = await loadPurposeHandler(purpose);
  } catch (err) {
    logError(`Could not load the ${purpose} handler:`, errorText(err));
    throw new RazorpayFlowError(503, DISABLED_MESSAGE, "RAZORPAY_UNAVAILABLE");
  }
  if (!handler || typeof handler.prepareOrder !== "function") {
    throw new RazorpayFlowError(400, "Unknown payment type.", "INVALID_PURPOSE");
  }

  const plainUser = toPlainUser(user);
  const prepared = await handler.prepareOrder({
    user: plainUser,
    body: body && typeof body === "object" ? body : {},
    settings,
  });
  if (!prepared || typeof prepared !== "object") {
    throw new Error(`prepareOrder(${purpose}) returned nothing`);
  }

  // 4. Amount
  const amount = prepared.amountPaise;
  if (!Number.isInteger(amount) || amount < 100) {
    throw new RazorpayFlowError(400, "Invalid payment amount.", "INVALID_AMOUNT");
  }

  const referenceId =
    prepared.referenceId === undefined || prepared.referenceId === null || prepared.referenceId === ""
      ? null
      : String(prepared.referenceId);

  // 5. Refuse a new payment while an earlier one for the same item is being processed
  if (referenceId && prepared.blockIfInFlight !== false) {
    const isShopOrder = purpose === "product_order";
    const blocking = isShopOrder
      ? ["paid", "fulfilling", "fulfilled", "needs_review"] // a shop order is paid once
      : ["paid", "fulfilling"];
    const filter = isShopOrder
      ? { purpose, referenceId, status: { $in: blocking } }
      : { userId, purpose, referenceId, status: { $in: blocking } };
    const inFlight = await RazorpayPayment.findOne(filter).select("status").lean();
    if (inFlight) {
      if (inFlight.status === "fulfilled") {
        throw new RazorpayFlowError(409, "This order has already been paid.", "ALREADY_PAID");
      }
      throw new RazorpayFlowError(
        409,
        "Your previous payment for this item is still being processed. Please wait a minute and refresh.",
        "PAYMENT_IN_PROGRESS"
      );
    }
  }

  const description = String(prepared.description || PURPOSE_LABELS[purpose] || "Payment").slice(0, 255);
  const notes = buildNotes({ purpose, userId, referenceId, extra: prepared.notes });
  const prefill = {
    name: `${plainUser.firstName || ""} ${plainUser.lastName || ""}`.trim(),
    email: String(plainUser.email || ""),
    contact: String(plainUser.mobile || ""),
  };
  const respond = (record, reused) => ({
    orderId: record.razorpayOrderId,
    keyId: settings.keyId,
    amount: record.amount,
    currency: record.currency || "INR",
    name: settings.brandName,
    description,
    prefill,
    notes,
    purpose,
    reused,
  });

  // 6. Reuse a recent unpaid order for the same item and amount
  const reusable = await RazorpayPayment.findOne({
    userId,
    purpose,
    referenceId,
    amount,
    status: "created",
    createdAt: { $gte: new Date(Date.now() - settings.orderReuseMs) },
  })
    .sort({ createdAt: -1 })
    .lean();
  if (reusable) {
    log(`Reusing order ${reusable.razorpayOrderId} (${purpose}) for user ${userId}`);
    return respond(reusable, true);
  }

  // 7. New Razorpay order
  const receipt = buildReceipt(purpose, userId);
  let order;
  try {
    order = await createOrder(
      { amount, currency: "INR", receipt, notes },
      { settings, timeoutMs: apiTimeout(deadline, settings) }
    );
  } catch (err) {
    if (err instanceof RazorpayFlowError) throw err;
    logError(`Could not create an order (${purpose}, user ${userId}):`, errorText(err));
    throw new RazorpayFlowError(
      502,
      "Could not start the online payment. Please try again in a moment.",
      "RAZORPAY_API_ERROR"
    );
  }
  if (
    !order ||
    !ORDER_ID_RE.test(String(order.id || "")) ||
    order.amount !== amount ||
    order.currency !== "INR"
  ) {
    logError("Unexpected create-order response:", {
      id: order?.id,
      amount: order?.amount,
      currency: order?.currency,
    });
    throw new RazorpayFlowError(
      502,
      "Could not start the online payment. Please try again in a moment.",
      "RAZORPAY_API_ERROR"
    );
  }

  const record = await RazorpayPayment.create({
    razorpayOrderId: order.id,
    receipt,
    purpose,
    userId,
    referenceId,
    domainId: prepared.domainId || new mongoose.Types.ObjectId(),
    snapshot: prepared.snapshot && typeof prepared.snapshot === "object" ? prepared.snapshot : {},
    amount,
    currency: "INR",
  });

  // 8. Checkout options for the client
  log(`Order ${order.id} created (${purpose}) for user ${userId}, amount ${amount} paise`);
  return respond(record.toObject(), false);
};

// ---------------------------------------------------------------------------
// Settle: accept a captured payment, then fulfil
// ---------------------------------------------------------------------------

const fetchPaymentEntity = (paymentId, settings, deadline) =>
  fetchPayment(paymentId, { settings, timeoutMs: apiTimeout(deadline, settings) });

const captureEntity = async (paymentId, amount, settings, deadline) => {
  try {
    const captured = await capturePayment(paymentId, amount, "INR", {
      settings,
      timeoutMs: apiTimeout(deadline, settings),
    });
    log(`Captured payment ${paymentId}`);
    return captured;
  } catch (err) {
    if (isAlreadyCapturedError(err)) return fetchPaymentEntity(paymentId, settings, deadline);
    throw err;
  }
};

// findOneAndUpdate that treats a duplicate key on razorpayPaymentId as "no match".
const conditionalUpdate = async (filter, update, options) => {
  try {
    return await RazorpayPayment.findOneAndUpdate(filter, update, options);
  } catch (err) {
    if (isMongoDuplicate(err)) {
      logError("Payment id is already recorded on another order record:", errorText(err, 200));
      return null;
    }
    throw err;
  }
};

const recordPaymentFailure = async (record, entity) => {
  await RazorpayPayment.updateOne(
    { _id: record._id, status: "created" },
    { $set: { lastPaymentError: failureText(entity) } }
  );
};

// A second captured payment on an order that already has one: record it for a
// refund. Never accepts it and never captures it. Returns true when recorded.
const noteExtraPayment = async (record, paymentId, given, { settings, deadline }) => {
  let entity = given && given.id === paymentId ? given : null;
  if (!entity) entity = await fetchPaymentEntity(paymentId, settings, deadline);

  if (String(entity?.order_id || "") !== record.razorpayOrderId) {
    logError(`Payment ${paymentId} is not on order ${record.razorpayOrderId}; ignored`);
    return false;
  }
  if (entity.status !== "captured") {
    log(`Further payment ${paymentId} on ${describe(record)} is "${entity.status}"; not recorded`);
    return false;
  }

  const result = await RazorpayPayment.updateOne(
    { _id: record._id, "extraPayments.paymentId": { $ne: paymentId } },
    {
      $push: {
        extraPayments: {
          paymentId,
          amount: Number(entity.amount) || 0,
          status: String(entity.status),
          seenAt: new Date(),
        },
      },
      $addToSet: {
        warnings: `Second payment on the same order — refund it: ${paymentId} (${formatEntityAmount(entity)})`,
      },
    }
  );
  if (result.modifiedCount) {
    logError(`EXTRA captured payment ${paymentId} on ${describe(record)}: refund needed`);
  }
  return true;
};

// Captured payment with the wrong amount or currency: keep it for an admin.
const flagAmountMismatch = async (record, entity, source, ctx) => {
  const reason =
    `Amount mismatch: paid ${formatEntityAmount(entity)}, expected ${formatInr(record.amount)} INR` +
    ` — refund or adjust (payment ${entity.id})`;
  const before = await conditionalUpdate(
    { _id: record._id, status: { $in: ["created", "expired"] }, razorpayPaymentId: null },
    {
      $set: {
        status: "needs_review",
        reviewReason: reason,
        razorpayPaymentId: entity.id,
        paidAt: new Date(),
        paidVia: source,
        paymentMethod: String(entity.method || ""),
      },
    },
    { new: false, lean: true }
  );
  if (before) {
    logError(`Needs review ${describe(record)}: ${reason}`);
    return;
  }
  const fresh = await loadRecord(record._id);
  if (fresh?.razorpayPaymentId && fresh.razorpayPaymentId !== entity.id) {
    await noteExtraPayment(fresh, entity.id, entity, ctx);
  }
};

// created/expired -> paid, atomically. Returns true when this call accepted it.
const acceptPayment = async (record, entity, source) => {
  const before = await conditionalUpdate(
    { _id: record._id, status: { $in: ["created", "expired"] }, razorpayPaymentId: null },
    {
      $set: {
        status: "paid",
        razorpayPaymentId: entity.id,
        paidAt: new Date(),
        paidVia: source,
        paymentMethod: String(entity.method || ""),
        lastPaymentError: "",
      },
    },
    { new: false, lean: true }
  );
  if (!before) return false;

  const late = before.status === "expired";
  log(`Payment ${entity.id} accepted for ${describe(record)} via ${source}${late ? " (late: order had expired)" : ""}`);
  if (late) {
    try {
      await RazorpayPayment.updateOne(
        { _id: record._id },
        { $addToSet: { warnings: `Late payment: captured after the order was marked expired (${entity.id})` } }
      );
    } catch (err) {
      logError("Could not add the late-payment warning:", errorText(err));
    }
  }
  return true;
};

// Runs fulfillment if there is enough time left; never throws for fulfillment
// problems. Returns the latest record.
const runFulfillment = async (record, payment, deadline) => {
  if (deadline - Date.now() < MIN_FULFILL_REMAINING_MS) {
    log(`Fulfillment of ${describe(record)} deferred: not enough time left in this request`);
    return (await loadRecord(record._id)) || record;
  }
  // Wait for the global fulfillment lock only as long as still leaves time to fulfil.
  const lockWaitMs = Math.max(0, deadline - Date.now() - MIN_FULFILL_REMAINING_MS);
  try {
    return (await fulfillRazorpayPayment(record._id, { payment, lockWaitMs })) || record;
  } catch (err) {
    logError(`Fulfillment of ${describe(record)} crashed:`, errorText(err));
    try {
      return (await loadRecord(record._id)) || record;
    } catch {
      return record;
    }
  }
};

/**
 * Accept a payment for an order record (if Razorpay says it is captured) and fulfil it.
 * Safe to call any number of times, concurrently, from any source.
 * @param {{ record: object, paymentId: string, payment?: object|null,
 *   source: "checkout"|"webhook"|"reconcile"|"status_check"|"admin_check", deadlineAt?: number }} input
 *   record: lean RazorpayPayment (may be stale). payment: a trusted Razorpay payment entity
 *   (signed webhook payload or authenticated API response), else it is fetched.
 * @returns {Promise<ReturnType<typeof toStatusView>>}
 * @throws {RazorpayFlowError} 400 (payment not on this order) / 503 TRY_AGAIN; RazorpayApiError
 */
export const settleRazorpayPayment = async ({ record, paymentId, payment = null, source, deadlineAt } = {}) => {
  if (!record?._id) throw new Error("settleRazorpayPayment: record is required");
  const deadline = deadlineFrom(deadlineAt);
  const settings = getRazorpaySettings();
  const via = PAID_VIA.includes(source) ? source : null;
  const pid = cleanString(String(paymentId || payment?.id || ""));
  if (!PAYMENT_ID_RE.test(pid)) {
    throw new RazorpayFlowError(400, "Invalid payment id.", "INVALID_REQUEST");
  }
  const given = payment && typeof payment === "object" && payment.id === pid ? payment : null;
  const ctx = { settings, deadline };
  const latestView = async () => toStatusView((await loadRecord(record._id)) || record);

  // 1. This order already has a payment (or is closed)
  if (record.razorpayPaymentId === pid) {
    if (record.status === "paid" || record.status === "fulfilling") {
      return toStatusView(await runFulfillment(record, given, deadline));
    }
    return toStatusView(record);
  }
  if (record.razorpayPaymentId || FINAL_STATUSES.includes(record.status)) {
    await noteExtraPayment(record, pid, given, ctx);
    return latestView();
  }

  // 2. Payment entity (trusted source only)
  let entity = given || (await fetchPaymentEntity(pid, settings, deadline));
  if (String(entity?.order_id || "") !== record.razorpayOrderId) {
    logError(`Payment ${pid} is on order ${entity?.order_id}, not ${record.razorpayOrderId}; refused`);
    throw new RazorpayFlowError(400, "This payment does not belong to this order.", "ORDER_MISMATCH");
  }

  // 3. Payment status
  if (entity.status === "failed") {
    await recordPaymentFailure(record, entity);
    return latestView();
  }
  if (entity.status !== "authorized" && entity.status !== "captured") {
    return toStatusView(record); // created / refunded / ...: nothing to do
  }
  const amountMatches = (e) => e.amount === record.amount && e.currency === "INR";
  if (!amountMatches(entity)) {
    if (entity.status === "captured") {
      await flagAmountMismatch(record, entity, via, ctx);
    } else {
      logError(
        `Authorized payment ${pid} on ${describe(record)} is ${formatEntityAmount(entity)}, ` +
          `expected ${formatInr(record.amount)} INR; not captured`
      );
    }
    return latestView();
  }
  if (entity.status === "authorized") {
    entity = await captureEntity(pid, record.amount, settings, deadline);
    if (String(entity?.order_id || "") !== record.razorpayOrderId || entity.status !== "captured") {
      log(`Payment ${pid} on ${describe(record)} is "${entity?.status}" after capture; not accepted yet`);
      return latestView();
    }
    if (!amountMatches(entity)) {
      await flagAmountMismatch(record, entity, via, ctx);
      return latestView();
    }
  }

  // 4. Accept (created/expired -> paid), exactly once
  const accepted = await acceptPayment(record, entity, via);
  if (!accepted) {
    const fresh = await loadRecord(record._id);
    if (!fresh) return toStatusView(record);
    if (fresh.razorpayPaymentId === pid) {
      if (fresh.status === "paid" || fresh.status === "fulfilling") {
        return toStatusView(await runFulfillment(fresh, entity, deadline));
      }
      return toStatusView(fresh);
    }
    if (fresh.razorpayPaymentId) {
      await noteExtraPayment(fresh, pid, entity, ctx);
      return latestView();
    }
    return toStatusView(fresh);
  }

  // 5. Deliver
  return toStatusView(await runFulfillment(record, entity, deadline));
};

// ---------------------------------------------------------------------------
// Fulfillment
// ---------------------------------------------------------------------------

// Final write of a fulfillment run; only applies while this run still holds the lease.
const finishFulfillment = async (lease, set) => {
  const result = await RazorpayPayment.updateOne(lease, { $set: set });
  return result.matchedCount > 0;
};

/**
 * Deliver what was paid for. Claims the payment (paid, or fulfilling with an
 * expired lease) so only one run is active, calls the purpose handler, records
 * the outcome. Handler errors are recorded (status back to "paid" + lastError)
 * and NOT thrown. Returns the latest lean record (unchanged if nothing to claim).
 * Runs hold the global fulfillment lock (one fulfillment at a time, see
 * FULFILLMENT_LOCK_ID). If it stays busy for lockWaitMs, nothing is claimed and
 * the payment stays "paid" (no attempt is counted); a later call fulfils it.
 * @param {any} recordId
 * @param {{ payment?: object|null, lockWaitMs?: number }} [opts]
 */
export const fulfillRazorpayPayment = async (recordId, { payment = null, lockWaitMs } = {}) => {
  const settings = getRazorpaySettings();

  // Callers with nothing to claim (done, or another run holds the lease) never queue for the lock.
  const current = await loadRecord(recordId);
  if (!isClaimable(current)) return current;

  const lockOwner = await acquireFulfillmentLock(settings, lockWaitMs);
  if (!lockOwner) {
    log(`Fulfillment of ${describe(current)} postponed: another fulfillment is running`);
    return (await loadRecord(recordId)) || current;
  }
  try {
    return await claimAndFulfill(recordId, { payment, settings });
  } finally {
    await releaseFulfillmentLock(lockOwner);
  }
};

// The body of fulfillRazorpayPayment; the caller holds the fulfillment lock.
const claimAndFulfill = async (recordId, { payment, settings }) => {
  const now = new Date();

  // 1. Claim
  const claimed = await RazorpayPayment.findOneAndUpdate(
    {
      _id: recordId,
      $or: [
        { status: "paid" },
        { status: "fulfilling", fulfillmentLeaseUntil: { $lt: now } },
        { status: "fulfilling", fulfillmentLeaseUntil: null },
      ],
    },
    {
      $set: {
        status: "fulfilling",
        fulfillmentLeaseUntil: new Date(now.getTime() + settings.fulfillLeaseMs),
      },
      $inc: { fulfillmentAttempts: 1 },
    },
    { new: true, lean: true }
  );
  if (!claimed) return loadRecord(recordId); // someone else holds it, or nothing to do

  if (!claimed.fulfillmentStartedAt) {
    try {
      await RazorpayPayment.updateOne(
        { _id: claimed._id, fulfillmentStartedAt: null },
        { $set: { fulfillmentStartedAt: now } },
        { timestamps: false }
      );
      claimed.fulfillmentStartedAt = now;
    } catch (err) {
      logError("Could not set fulfillmentStartedAt:", errorText(err));
    }
  }

  // Every final write is conditional on still holding this exact lease.
  const lease = {
    _id: claimed._id,
    status: "fulfilling",
    fulfillmentLeaseUntil: claimed.fulfillmentLeaseUntil,
  };
  const attempt = claimed.fulfillmentAttempts;
  const tag = `${describe(claimed)} attempt ${attempt}`;
  const startedAt = Date.now();

  // 2. Too many attempts (failed or timed out): stop and ask an admin
  if (attempt > settings.maxFulfillAttempts) {
    const reason = `Fulfillment failed ${attempt - 1} times: ${
      claimed.lastError || "it did not finish (timeout or crash)"
    }`.slice(0, 1000);
    await finishFulfillment(lease, { status: "needs_review", reviewReason: reason, fulfillmentLeaseUntil: null });
    logError(`Needs review ${tag}: ${reason}`);
    return loadRecord(claimed._id);
  }

  // 3. Handler
  let outcome = null;
  let failure = null;
  try {
    const handler = await loadPurposeHandler(claimed.purpose);
    if (!handler || typeof handler.fulfill !== "function") {
      outcome = {
        outcome: "needs_review",
        reviewReason: `No fulfillment handler for purpose "${claimed.purpose}"`,
      };
    } else {
      const user = await User.findOne({ userId: claimed.userId }).select("-password").lean();
      outcome = await handler.fulfill({
        record: claimed,
        user: user || null,
        payment: payment || null,
        settings,
      });
    }
  } catch (err) {
    failure = err;
  }

  // 4. Record the outcome
  const kind = failure ? null : outcome?.outcome;
  const ms = Date.now() - startedAt;
  if (kind === "fulfilled" || kind === "already_fulfilled") {
    const ok = await finishFulfillment(lease, {
      status: "fulfilled",
      fulfilledAt: new Date(),
      fulfillmentResult: toPlainJson(outcome.result),
      fulfillmentLeaseUntil: null,
      lastError: "",
    });
    if (ok) log(`Fulfilled ${tag} (${kind}) in ${ms}ms`);
    else logError(`Fulfilled ${tag} but the lease had expired; the next run records it`);
  } else if (kind === "needs_review") {
    const reason = String(outcome.reviewReason || "Fulfillment needs a manual check (no reason given)").slice(0, 1000);
    const ok = await finishFulfillment(lease, {
      status: "needs_review",
      reviewReason: reason,
      fulfillmentLeaseUntil: null,
    });
    logError(`Needs review ${tag}: ${reason}${ok ? "" : " (lease had expired)"}`);
  } else {
    const message = failure
      ? errorText(failure)
      : `Handler returned an invalid outcome: ${String(outcome?.outcome ?? outcome)}`.slice(0, 500);
    if (attempt >= settings.maxFulfillAttempts) {
      const reason = `Fulfillment failed ${attempt} times: ${message}`.slice(0, 1000);
      await finishFulfillment(lease, {
        status: "needs_review",
        reviewReason: reason,
        lastError: message,
        fulfillmentLeaseUntil: null,
      });
      logError(`Needs review ${tag}: ${reason}`);
    } else {
      await finishFulfillment(lease, { status: "paid", fulfillmentLeaseUntil: null, lastError: message });
      logError(`Fulfillment failed ${tag} after ${ms}ms (will retry): ${message}`);
    }
  }

  return loadRecord(claimed._id);
};

// ---------------------------------------------------------------------------
// Provider checks (status refresh, admin check, reconcile)
// ---------------------------------------------------------------------------

/**
 * Ask Razorpay for the order's payments and settle a captured/authorized one.
 * Further captured payments are recorded for a refund.
 * @param {object} record lean RazorpayPayment
 * @param {{ source?: string, deadlineAt?: number }} [opts]
 * @returns {Promise<{ found: boolean, record: object }>}
 * @throws {RazorpayApiError | RazorpayFlowError}
 */
export const syncOrderWithRazorpay = async (record, { source = "reconcile", deadlineAt } = {}) => {
  const deadline = deadlineFrom(deadlineAt);
  const settings = getRazorpaySettings();
  const items = await fetchOrderPayments(record.razorpayOrderId, {
    settings,
    timeoutMs: apiTimeout(deadline, settings),
  });

  const mine = items.filter(
    (p) =>
      p &&
      typeof p === "object" &&
      p.order_id === record.razorpayOrderId &&
      PAYMENT_ID_RE.test(String(p.id || ""))
  );
  const byTime = (a, b) => (Number(a.created_at) || 0) - (Number(b.created_at) || 0);
  const captured = mine.filter((p) => p.status === "captured").sort(byTime);
  const authorized = mine.filter((p) => p.status === "authorized").sort(byTime);
  const primary = captured[0] || authorized[0] || null;

  if (!primary) {
    const failed = mine.filter((p) => p.status === "failed").sort(byTime).pop();
    if (failed) await recordPaymentFailure(record, failed);
    return { found: false, record: (await loadRecord(record._id)) || record };
  }

  await settleRazorpayPayment({ record, paymentId: primary.id, payment: primary, source, deadlineAt: deadline });

  let fresh = await loadRecord(record._id);
  if (fresh?.razorpayPaymentId && captured.length > 1) {
    for (const extra of captured) {
      if (extra.id === fresh.razorpayPaymentId) continue;
      await noteExtraPayment(fresh, extra.id, extra, { settings, deadline });
    }
    fresh = await loadRecord(record._id);
  }
  return { found: true, record: fresh || record };
};

// One on-demand check of a record: unpaid -> ask Razorpay; paid (or a stale
// fulfilling lease) -> run fulfillment. throttleMs limits how often one record
// is checked (lastProviderCheckAt). Returns { record, action }.
const refreshRecord = async (record, { source, throttleMs = 0, deadlineAt } = {}) => {
  const deadline = deadlineFrom(deadlineAt);
  const settings = getRazorpaySettings();
  const now = Date.now();
  const status = record.status;

  if (!["created", "expired", "paid", "fulfilling"].includes(status) || leaseIsActive(record, now)) {
    return { record, action: "none" };
  }
  const needsProvider = status === "created" || status === "expired";
  if (needsProvider && !settings.configured) return { record, action: "not_configured" };

  const filter = { _id: record._id, status };
  if (throttleMs > 0) {
    filter.$or = [
      { lastProviderCheckAt: null },
      { lastProviderCheckAt: { $lt: new Date(now - throttleMs) } },
    ];
  }
  const update = { $set: { lastProviderCheckAt: new Date(now) } };
  if (needsProvider) update.$inc = { providerCheckCount: 1 };
  const claimed = await RazorpayPayment.findOneAndUpdate(filter, update, {
    new: true,
    lean: true,
    timestamps: false,
  });
  if (!claimed) return { record: (await loadRecord(record._id)) || record, action: "throttled" };

  if (needsProvider) {
    const synced = await syncOrderWithRazorpay(claimed, { source, deadlineAt: deadline });
    return { record: synced.record, action: synced.found ? "settled" : "no_payment" };
  }
  return { record: await runFulfillment(claimed, null, deadline), action: "fulfillment" };
};

// ---------------------------------------------------------------------------
// User endpoints
// ---------------------------------------------------------------------------

/**
 * Checkout success handler -> verify the signature, then settle.
 * @returns {Promise<ReturnType<typeof toStatusView>>}
 * @throws {RazorpayFlowError} 400 BAD_SIGNATURE / INVALID_REQUEST, 404 NOT_FOUND, 503; RazorpayApiError
 */
export const verifyCheckoutPayment = async ({
  user,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
} = {}) => {
  const deadlineAt = Date.now() + REQUEST_BUDGET_MS;
  const settings = getRazorpaySettings();
  if (!settings.configured) {
    throw new RazorpayFlowError(503, "Online payment is not available right now.", "RAZORPAY_NOT_CONFIGURED");
  }
  const orderId = cleanString(razorpayOrderId);
  const paymentId = cleanString(razorpayPaymentId);
  const signature = cleanString(razorpaySignature);
  if (!ORDER_ID_RE.test(orderId) || !PAYMENT_ID_RE.test(paymentId) || !signature) {
    throw new RazorpayFlowError(400, "Payment details are missing or invalid.", "INVALID_REQUEST");
  }

  // Signature first: proves Razorpay issued this payment for this order.
  if (!verifyCheckoutSignature({ orderId, paymentId, signature, secret: settings.keySecret })) {
    logError(`Bad checkout signature for ${orderId} / ${paymentId} (user ${user?.userId || "?"})`);
    throw new RazorpayFlowError(
      400,
      "We could not verify this payment. If money was debited, it will be updated automatically shortly — please do not pay again.",
      "BAD_SIGNATURE"
    );
  }

  // Then ownership: someone else's order is "not found".
  const record = await RazorpayPayment.findOne({
    razorpayOrderId: orderId,
    userId: String(user?.userId || ""),
  }).lean();
  if (!record) throw notFoundError();

  return settleRazorpayPayment({ record, paymentId, payment: null, source: "checkout", deadlineAt });
};

/**
 * Status of one of the user's payments. refresh=true also checks with Razorpay
 * (unpaid) or resumes fulfillment (paid), at most once per 5s per payment.
 * Provider problems never fail this call: the last known status is returned.
 */
export const getPaymentStatusForUser = async ({ user, razorpayOrderId, refresh = false } = {}) => {
  const deadlineAt = Date.now() + REQUEST_BUDGET_MS;
  const orderId = cleanString(razorpayOrderId);
  if (!ORDER_ID_RE.test(orderId)) throw notFoundError();
  const record = await RazorpayPayment.findOne({
    razorpayOrderId: orderId,
    userId: String(user?.userId || ""),
  }).lean();
  if (!record) throw notFoundError();
  if (!refresh) return toStatusView(record);

  try {
    const { record: latest } = await refreshRecord(record, {
      source: "status_check",
      throttleMs: STATUS_REFRESH_MIN_GAP_MS,
      deadlineAt,
    });
    return toStatusView(latest || record);
  } catch (err) {
    logError(`Status refresh of ${describe(record)} failed:`, errorText(err));
    try {
      return toStatusView((await loadRecord(record._id)) || record);
    } catch {
      return toStatusView(record);
    }
  }
};

// ---------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------

const reply = (status, body) => ({ status, body });

/**
 * Razorpay webhook. Works whenever the webhook secret is set (and the keys, for
 * captures), even with RAZORPAY_ENABLED off, so started payments still finish.
 * @param {{ rawBody: Buffer|null, signature?: string, eventId?: string }} input
 * @returns {Promise<{ status: number, body: object }>}
 */
export const handleWebhookEvent = async ({ rawBody, signature, eventId } = {}) => {
  const deadlineAt = Date.now() + REQUEST_BUDGET_MS;
  const settings = getRazorpaySettings();
  if (!settings.webhookSecret) {
    return reply(503, { success: false, message: "Webhook is not configured" });
  }
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
    logError("Webhook without a raw body (is express.raw mounted for /api/razorpay/webhook?)");
    return reply(400, { success: false, message: "Missing request body" });
  }
  if (!verifyWebhookSignature({ rawBody, signature, secret: settings.webhookSecret })) {
    logError("Webhook with an invalid signature rejected");
    return reply(400, { success: false, message: "Invalid signature" });
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    logError("Signed webhook body is not valid JSON");
    return reply(400, { success: false, message: "Invalid JSON" });
  }

  // Fail fast (Razorpay retries) instead of waiting for buffered queries to time out.
  if (mongoose.connection.readyState !== 1) {
    logError("Webhook received while the database is not connected; Razorpay will retry");
    return reply(503, { success: false, message: "Temporarily unavailable" });
  }

  const type = String(event?.event || "");
  const evId = cleanString(eventId).slice(0, 100);
  const ignored = () => reply(200, { success: true, ignored: true });

  if (!SETTLE_EVENTS.includes(type) && type !== "payment.failed") return ignored();

  const entity = event?.payload?.payment?.entity;
  if (
    !entity ||
    typeof entity !== "object" ||
    !ORDER_ID_RE.test(String(entity.order_id || "")) ||
    !PAYMENT_ID_RE.test(String(entity.id || ""))
  ) {
    return ignored();
  }

  const record = await RazorpayPayment.findOne({ razorpayOrderId: entity.order_id }).lean();
  if (!record) return ignored(); // not one of ours (other integrations on the same account)

  if (type === "payment.failed") {
    const set = { lastPaymentError: failureText(entity) };
    if (evId) set.lastWebhookEventId = evId;
    await RazorpayPayment.updateOne({ _id: record._id, status: "created" }, { $set: set });
    log(`Payment ${entity.id} failed on ${describe(record)}: ${set.lastPaymentError}`);
    return reply(200, { success: true });
  }

  try {
    const view = await settleRazorpayPayment({
      record,
      paymentId: entity.id,
      payment: entity,
      source: "webhook",
      deadlineAt,
    });
    if (evId) {
      await RazorpayPayment.updateOne(
        { _id: record._id },
        { $set: { lastWebhookEventId: evId } },
        { timestamps: false }
      );
    }
    return reply(200, { success: true, status: view?.status });
  } catch (err) {
    if (err instanceof RazorpayFlowError && err.httpStatus < 500) {
      logError(`Webhook ${type} for ${describe(record)} ignored: ${err.message}`);
      return ignored();
    }
    logError(`Webhook ${type} for ${describe(record)} failed (Razorpay will retry):`, errorText(err));
    return reply(503, { success: false, message: "Temporary error, please retry" });
  }
};

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

const findRecordForAdmin = async (id) => {
  const value = String(id || "");
  if (!OBJECT_ID_RE.test(value)) throw notFoundError();
  const record = await RazorpayPayment.findById(value).lean();
  if (!record) throw notFoundError();
  return record;
};

/**
 * Admin "Check with Razorpay": unpaid (created/expired) -> ask Razorpay and settle;
 * paid or stale fulfilling -> run fulfillment. Never re-runs needs_review/fulfilled/resolved.
 * @returns {Promise<{ record: object, message: string }>} record includes `user`
 */
export const adminCheckPayment = async (id) => {
  const deadlineAt = Date.now() + REQUEST_BUDGET_MS;
  const record = await findRecordForAdmin(id);
  const settings = getRazorpaySettings();

  if (leaseIsActive(record)) {
    return {
      record: await attachUsers(record),
      message: "Fulfillment is running right now. Check again in a minute.",
    };
  }
  if (!["created", "expired", "paid", "fulfilling"].includes(record.status)) {
    return {
      record: await attachUsers(record),
      message: `Nothing to check: this payment is ${record.status}.`,
    };
  }
  if ((record.status === "created" || record.status === "expired") && !settings.configured) {
    throw new RazorpayFlowError(503, "Razorpay keys are not configured on the server.", "RAZORPAY_NOT_CONFIGURED");
  }

  const { record: latest, action } = await refreshRecord(record, { source: "admin_check", deadlineAt });
  const current = latest || record;
  let message;
  if (action === "no_payment") message = "No successful payment found on Razorpay for this order yet.";
  else if (current.status === "fulfilled") message = "Payment confirmed and fulfilled.";
  else if (current.status === "needs_review") message = "Payment needs review. See the review reason.";
  else if (current.status === "paid") message = "Payment confirmed; fulfillment did not finish yet. See the last error.";
  else message = `Status: ${current.status}.`;
  log(`Admin check of ${describe(current)}: ${action} -> ${current.status}`);
  return { record: await attachUsers(current), message };
};

/**
 * Admin closes a needs_review payment after handling it (refund, manual fix...).
 * @returns {Promise<object>} the updated record, with `user`
 */
export const adminResolvePayment = async (id, adminUserId, note) => {
  const text = String(note ?? "").trim().slice(0, 1000);
  if (!text) {
    throw new RazorpayFlowError(400, "Please add a note describing how this was resolved.", "NOTE_REQUIRED");
  }
  const value = String(id || "");
  if (!OBJECT_ID_RE.test(value)) throw notFoundError();

  const updated = await RazorpayPayment.findOneAndUpdate(
    { _id: value, status: "needs_review" },
    {
      $set: {
        status: "resolved",
        resolvedAt: new Date(),
        resolvedBy: String(adminUserId || ""),
        resolutionNote: text,
      },
    },
    { new: true, lean: true }
  );
  if (!updated) {
    const existing = await RazorpayPayment.findById(value).select("status").lean();
    if (!existing) throw notFoundError();
    throw new RazorpayFlowError(
      409,
      `Only payments that need review can be resolved (this one is ${existing.status}).`,
      "INVALID_STATUS"
    );
  }
  log(`Admin ${adminUserId} resolved ${describe(updated)}`);
  return attachUsers(updated);
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toInt = (value, fallback, min, max) => {
  const n = parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

/**
 * Admin list with filters. query: { status, purpose, search, page, limit }.
 * search matches order id, payment id, user id or receipt (case-insensitive).
 * @returns {Promise<{ payments: object[], pagination: { page, limit, total, pages }, counts: Object<string, number> }>}
 */
export const listPaymentsForAdmin = async (query = {}) => {
  const page = toInt(query.page, 1, 1, 100000);
  const limit = toInt(query.limit, 20, 1, 100);

  // `base` drives the per-status counts; `filter` adds the status filter.
  const base = {};
  if (typeof query.purpose === "string" && RAZORPAY_PURPOSES.includes(query.purpose)) {
    base.purpose = query.purpose;
  }
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 100) : "";
  if (search) {
    const re = new RegExp(escapeRegex(search), "i");
    base.$or = [{ razorpayOrderId: re }, { razorpayPaymentId: re }, { userId: re }, { receipt: re }];
  }
  const filter = { ...base };
  if (typeof query.status === "string" && RAZORPAY_PAYMENT_STATUSES.includes(query.status)) {
    filter.status = query.status;
  }

  const [total, rows, grouped] = await Promise.all([
    RazorpayPayment.countDocuments(filter),
    RazorpayPayment.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    RazorpayPayment.aggregate([{ $match: base }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);

  const counts = Object.fromEntries(RAZORPAY_PAYMENT_STATUSES.map((s) => [s, 0]));
  for (const g of grouped) {
    if (g?._id && Object.prototype.hasOwnProperty.call(counts, g._id)) counts[g._id] = g.n;
  }

  return {
    payments: await attachUsers(rows),
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    counts,
  };
};
