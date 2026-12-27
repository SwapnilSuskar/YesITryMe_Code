// Minimal Razorpay REST client (https://razorpay.com/docs/api/).
//
// Why not the official SDK: it pulls a newer axios, has no request timeout
// (Vercel functions stop at ~10s) and turns network errors into TypeErrors.
//
// - Keys and the timeout are read from settings on EVERY call (nothing at import).
// - Every failure is normalised into a RazorpayApiError that never contains the
//   key secret (axios errors carry the auth config, so they are never re-thrown).
// - Tests replace the HTTP layer with setRazorpayTransportForTests(fn).

import axios from "axios";
import { getRazorpaySettings } from "../../config/razorpay.js";

const BASE_URL = "https://api.razorpay.com/v1";
const MIN_TIMEOUT_MS = 500;

export class RazorpayApiError extends Error {
  /**
   * @param {{ httpStatus?: number, code?: string, description?: string, isTimeout?: boolean,
   *           method?: string, path?: string }} [info]
   */
  constructor({ httpStatus = 0, code = "", description = "", isTimeout = false, method = "", path = "" } = {}) {
    const what = `${method} ${path}`.trim();
    const why = isTimeout
      ? "timed out"
      : `${httpStatus || "no response"}${code ? ` ${code}` : ""}${description ? `: ${description}` : ""}`;
    super(`Razorpay API${what ? ` ${what}` : ""} failed (${why})`);
    this.name = "RazorpayApiError";
    this.httpStatus = Number(httpStatus) || 0;
    this.code = String(code || "");
    this.description = String(description || "").slice(0, 500);
    this.isTimeout = Boolean(isTimeout);
  }
}

// One shared instance. Auth and timeout are passed per request.
const http = axios.create({
  baseURL: BASE_URL,
  headers: { Accept: "application/json", "Content-Type": "application/json" },
});

let testTransport = null;

/**
 * Replace the HTTP layer in tests. fn({ method, path, data, timeoutMs }) must
 * resolve with the response JSON, or reject (a RazorpayApiError, an axios-like
 * error with .response, or anything else = network error). Pass null to restore.
 * @param {null | ((req: { method: string, path: string, data?: any, timeoutMs: number }) => Promise<any>)} fn
 */
export const setRazorpayTransportForTests = (fn) => {
  testTransport = typeof fn === "function" ? fn : null;
};

const pick = (value) => (value === undefined || value === null ? "" : String(value));

const isTimeoutError = (err) => {
  const code = String(err?.code || "");
  return (
    code === "ECONNABORTED" ||
    code === "ETIMEDOUT" ||
    code === "ERR_CANCELED" || // our AbortSignal.timeout fired
    err?.name === "TimeoutError" ||
    err?.name === "AbortError" ||
    /timeout/i.test(String(err?.message || ""))
  );
};

// Turn any thrown value into a RazorpayApiError. Copies only safe fields.
const normalizeError = (err, method, path) => {
  if (err instanceof RazorpayApiError) return err;

  const response = err?.response;
  if (response && typeof response === "object") {
    const body = response.data && typeof response.data === "object" ? response.data : {};
    const e = body.error && typeof body.error === "object" ? body.error : {};
    return new RazorpayApiError({
      httpStatus: response.status,
      code: pick(e.code) || "HTTP_ERROR",
      description: pick(e.description) || pick(e.reason),
      method,
      path,
    });
  }

  // Razorpay-SDK-like shape { statusCode, error: { code, description } } (tests)
  if (err && typeof err === "object" && Number(err.statusCode) > 0) {
    const e = err.error && typeof err.error === "object" ? err.error : {};
    return new RazorpayApiError({
      httpStatus: err.statusCode,
      code: pick(e.code) || "HTTP_ERROR",
      description: pick(e.description),
      method,
      path,
    });
  }

  if (isTimeoutError(err)) {
    return new RazorpayApiError({ code: "TIMEOUT", isTimeout: true, method, path });
  }

  return new RazorpayApiError({
    code: pick(err?.code) || "NETWORK_ERROR",
    description: pick(err?.message).slice(0, 200),
    method,
    path,
  });
};

const withTimeout = (promise, timeoutMs) => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error("timeout");
      e.code = "ETIMEDOUT";
      reject(e);
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

/**
 * @param {"GET"|"POST"} method
 * @param {string} path  path below /v1, e.g. "/orders"
 * @param {any} [data]
 * @param {{ timeoutMs?: number, settings?: ReturnType<typeof getRazorpaySettings> }} [opts]
 */
const request = async (method, path, data, opts = {}) => {
  const settings = opts.settings || getRazorpaySettings();
  if (!settings.configured) {
    throw new RazorpayApiError({
      code: "NOT_CONFIGURED",
      description: "Razorpay keys are not configured",
      method,
      path,
    });
  }

  const requested = Number(opts.timeoutMs);
  const timeoutMs = Math.max(
    MIN_TIMEOUT_MS,
    Math.min(settings.apiTimeoutMs, Number.isFinite(requested) && requested > 0 ? requested : settings.apiTimeoutMs)
  );

  if (testTransport) {
    try {
      return await withTimeout(Promise.resolve(testTransport({ method, path, data, timeoutMs })), timeoutMs);
    } catch (err) {
      throw normalizeError(err, method, path);
    }
  }

  try {
    const response = await http.request({
      method,
      url: path,
      data,
      auth: { username: settings.keyId, password: settings.keySecret },
      // `timeout` is axios' socket timeout; the signal caps the whole call
      // (DNS + connect + response) so Vercel's time limit is never hit here.
      timeout: timeoutMs,
      signal: AbortSignal.timeout(timeoutMs),
      maxRedirects: 0,
    });
    return response.data;
  } catch (err) {
    throw normalizeError(err, method, path);
  }
};

const idPath = (value) => encodeURIComponent(String(value ?? ""));

/**
 * Create an order. body: { amount (paise), currency, receipt, notes }.
 * @returns {Promise<{ id: string, amount: number, currency: string, receipt: string, status: string }>}
 */
export const createOrder = (body, opts) => request("POST", "/orders", body, opts);

/** Fetch an order by id (order_xxx). */
export const fetchOrder = (orderId, opts) => request("GET", `/orders/${idPath(orderId)}`, undefined, opts);

/**
 * All payment attempts of an order.
 * @returns {Promise<Array<object>>} Razorpay payment entities (may be empty)
 */
export const fetchOrderPayments = async (orderId, opts) => {
  const body = await request("GET", `/orders/${idPath(orderId)}/payments`, undefined, opts);
  return Array.isArray(body?.items) ? body.items : [];
};

/** Fetch a payment by id (pay_xxx). */
export const fetchPayment = (paymentId, opts) =>
  request("GET", `/payments/${idPath(paymentId)}`, undefined, opts);

/** Capture an authorized payment. amount in paise. Returns the payment entity. */
export const capturePayment = (paymentId, amount, currency = "INR", opts) =>
  request("POST", `/payments/${idPath(paymentId)}/capture`, { amount, currency }, opts);

/** True when Razorpay refused a capture because the payment is already captured. */
export const isAlreadyCapturedError = (err) =>
  err instanceof RazorpayApiError && /already been captured|already captured/i.test(err.description);
