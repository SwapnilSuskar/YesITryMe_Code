// HTTP layer for Razorpay online payments (/api/razorpay). All logic lives in
// services/razorpay/paymentService.js; this file only maps requests/responses.
// Responses: { success, message?, data?, code? } (code = machine-readable error code).

import crypto from "node:crypto";
import {
  getRazorpaySettings,
  isPurposeEnabledForUser,
  RAZORPAY_PURPOSES,
} from "../config/razorpay.js";
import { RazorpayFlowError } from "../services/razorpay/contract.js";
import { RazorpayApiError } from "../services/razorpay/api.js";
import {
  adminCheckPayment,
  adminResolvePayment,
  createCheckoutOrder,
  getPaymentStatusForUser,
  handleWebhookEvent,
  listPaymentsForAdmin,
  verifyCheckoutPayment,
} from "../services/razorpay/paymentService.js";
import { reconcileRazorpayPayments } from "../services/razorpay/reconciler.js";

const devError = (error) =>
  process.env.NODE_ENV === "development" ? error?.message : undefined;

// Known errors keep their status/message; anything else is a logged 500.
const sendError = (res, error, fallbackMessage, logLabel) => {
  if (error instanceof RazorpayFlowError) {
    return res.status(error.httpStatus).json({
      success: false,
      message: error.message,
      code: error.code,
    });
  }
  if (error instanceof RazorpayApiError) {
    console.error(`[Razorpay] ${logLabel}:`, error.message);
    return res.status(502).json({
      success: false,
      message: "The payment provider did not respond. Please try again in a moment.",
      code: "RAZORPAY_API_ERROR",
    });
  }
  console.error(`[Razorpay] ${logLabel}:`, error?.message || error);
  return res.status(500).json({
    success: false,
    message: fallbackMessage,
    error: devError(error),
  });
};

// ==================== User ====================

/** GET /api/razorpay/config — what the client may show for this user. */
export const getRazorpayConfig = async (req, res) => {
  try {
    const settings = getRazorpaySettings();
    const user = req.user;
    const accountOk = Boolean(user) && user.status !== "blocked" && user.isActive !== false;
    const purposes =
      settings.enabled && accountOk
        ? RAZORPAY_PURPOSES.filter((p) => isPurposeEnabledForUser(p, user.userId, settings))
        : [];
    const enabled = purposes.length > 0;
    return res.status(200).json({
      success: true,
      data: {
        enabled,
        keyId: enabled ? settings.keyId : null,
        purposes,
        topUp: { minInr: settings.topUpMinInr, maxInr: settings.topUpMaxInr },
        brandName: settings.brandName,
      },
    });
  } catch (error) {
    return sendError(res, error, "Could not load payment options", "Config failed");
  }
};

/** POST /api/razorpay/orders — start an online payment. */
export const createRazorpayOrder = async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const data = await createCheckoutOrder({ user: req.user, purpose: body.purpose, body });
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return sendError(res, error, "Could not start the online payment", "Create order failed");
  }
};

/** POST /api/razorpay/verify — Razorpay Checkout success handler. */
export const verifyRazorpayPayment = async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const data = await verifyCheckoutPayment({
      user: req.user,
      razorpayOrderId: body.razorpay_order_id,
      razorpayPaymentId: body.razorpay_payment_id,
      razorpaySignature: body.razorpay_signature,
    });
    return res.status(200).json({ success: true, message: data?.message, data });
  } catch (error) {
    return sendError(res, error, "Could not confirm the payment yet", "Verify failed");
  }
};

/** GET /api/razorpay/orders/:orderId/status?refresh=1 — owner only. */
export const getRazorpayOrderStatus = async (req, res) => {
  try {
    const refreshParam = String(req.query?.refresh ?? "").toLowerCase();
    const data = await getPaymentStatusForUser({
      user: req.user,
      razorpayOrderId: req.params.orderId,
      refresh: refreshParam === "1" || refreshParam === "true",
    });
    return res.status(200).json({ success: true, message: data?.message, data });
  } catch (error) {
    return sendError(res, error, "Could not load the payment status", "Status failed");
  }
};

// ==================== Webhook (no login; signature-checked) ====================

/** POST /api/razorpay/webhook — needs the raw body (express.raw in index.js). */
export const razorpayWebhook = async (req, res) => {
  try {
    let rawBody = null;
    if (Buffer.isBuffer(req.body)) rawBody = req.body;
    else if (Buffer.isBuffer(req.rawBody)) rawBody = req.rawBody;

    const { status, body } = await handleWebhookEvent({
      rawBody,
      signature: req.get("x-razorpay-signature"),
      eventId: req.get("x-razorpay-event-id"),
    });
    return res.status(status).json(body);
  } catch (error) {
    console.error("[Razorpay] Webhook failed (Razorpay will retry):", error?.message || error);
    return res.status(500).json({ success: false, message: "Webhook processing failed" });
  }
};

// ==================== Scheduled job ====================

// Constant-time check of "Authorization: Bearer <CRON_SECRET>". Both sides
// are hashed first so the buffers always have equal length.
const isCronRequestAuthorized = (authorizationHeader, secret) => {
  if (typeof authorizationHeader !== "string" || !authorizationHeader) {
    return false;
  }
  const digest = (value) => crypto.createHash("sha256").update(value).digest();
  return crypto.timingSafeEqual(digest(authorizationHeader), digest(`Bearer ${secret}`));
};

/**
 * GET|POST /api/razorpay/cron/reconcile — one reconcile run. The scheduler must
 * send "Authorization: Bearer <CRON_SECRET>". Responds with counts only.
 */
export const runRazorpayReconcile = async (req, res) => {
  const secret = process.env.CRON_SECRET || "";
  if (!secret) {
    return res.status(503).json({
      success: false,
      message: "Reconcile job is not configured",
    });
  }
  if (!isCronRequestAuthorized(req.headers.authorization, secret)) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }

  try {
    const summary = await reconcileRazorpayPayments();
    return res.status(200).json({
      success: true,
      data: {
        ran: Boolean(summary?.ran),
        reason: summary?.reason,
        fulfilled: summary?.fulfilled ?? 0,
        settled: summary?.settled ?? 0,
        expired: summary?.expired ?? 0,
        checked: summary?.checked ?? 0,
        errors: summary?.errors ?? 0,
        durationMs: summary?.durationMs ?? 0,
      },
    });
  } catch (error) {
    console.error("[Razorpay][Reconcile] Cron run failed:", error?.message || error);
    return res.status(500).json({
      success: false,
      message: "Reconcile job failed",
    });
  }
};

// ==================== Admin ====================

/** GET /api/razorpay/admin/payments?status=&purpose=&search=&page=&limit= */
export const adminListRazorpayPayments = async (req, res) => {
  try {
    const data = await listPaymentsForAdmin(req.query || {});
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return sendError(res, error, "Could not load online payments", "Admin list failed");
  }
};

/** POST /api/razorpay/admin/payments/:id/check — re-check with Razorpay / resume fulfillment. */
export const adminCheckRazorpayPayment = async (req, res) => {
  try {
    const { record, message } = await adminCheckPayment(req.params.id);
    return res.status(200).json({ success: true, message, data: record });
  } catch (error) {
    return sendError(res, error, "Could not check this payment", "Admin check failed");
  }
};

/** PATCH /api/razorpay/admin/payments/:id/resolve — body { note } (required). */
export const adminResolveRazorpayPayment = async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const record = await adminResolvePayment(req.params.id, req.user?.userId, body.note);
    return res.status(200).json({ success: true, message: "Payment marked as resolved", data: record });
  } catch (error) {
    return sendError(res, error, "Could not resolve this payment", "Admin resolve failed");
  }
};
