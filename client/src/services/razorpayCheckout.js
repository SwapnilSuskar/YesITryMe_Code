import axios from "axios";
import api, { API_ENDPOINTS } from "../config/api";

/**
 * Razorpay online checkout (alternative to the manual QR + screenshot flow).
 *
 * The SERVER decides whether online payment is available (GET /api/razorpay/config).
 * While it says "disabled" nothing here loads Razorpay or creates orders, and the
 * UI renders nothing, so the manual flow behaves exactly as before.
 *
 * Orders are created only from a click (never from an effect: StrictMode runs
 * effects twice), and only one checkout can be open at a time.
 *
 *   const { status, view } = await payWithRazorpay({ purpose: "package", payload: { packageId } });
 *   // status: "fulfilled" | "needs_review" | "paid" | "fulfilling" | "resolved" | "processing" ...
 *   // rejects { code: "DISMISSED" | "FAILED" | "ERROR", message } BEFORE any money moved.
 *   // Once Razorpay reports a successful payment it always RESOLVES (never rejects):
 *   // a payment that is still being confirmed comes back as a non-"fulfilled" status.
 */

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
const BRAND_COLOR = "#CC3E00";

const SCRIPT_TIMEOUT_MS = 15000;
const CONFIG_TIMEOUT_MS = 8000;
const CREATE_ORDER_TIMEOUT_MS = 15000;
// The server may run the whole fulfillment inside /verify (Vercel limit ~10s).
const VERIFY_TIMEOUT_MS = 25000;
const STATUS_TIMEOUT_MS = 12000;
const DISMISS_CHECK_TIMEOUT_MS = 6000;
const POLL_INTERVAL_MS = 2500;
const POLL_MAX_MS = 40000;

const CONFIG_TTL_MS = 5 * 60 * 1000;
const CONFIG_ERROR_TTL_MS = 60 * 1000;

/** Statuses where we know the money arrived (or support took over). */
const SETTLED_STATUSES = new Set(["fulfilled", "needs_review", "resolved"]);
/** Statuses where the payment was accepted and fulfillment is still running. */
const IN_PROGRESS_STATUSES = new Set(["paid", "fulfilling"]);

export const RAZORPAY_STAGES = Object.freeze({
  CREATING: "creating",
  CHECKOUT_OPEN: "checkout_open",
  FAILED_ATTEMPT: "failed_attempt",
  CHECKING: "checking",
  VERIFYING: "verifying",
  CONFIRMING: "confirming",
});

const MSG = {
  network:
    "Could not reach the server. Check your internet connection and try again.",
  createFailed:
    "Could not start the online payment. Please try again or use the manual payment option.",
  script:
    "Could not open the Razorpay payment window. Check your internet connection and try again, or use the manual payment option.",
  busy: "A payment window is already open. Please finish or close it first.",
  dismissed: "Payment cancelled. You have not been charged.",
  failed: "Payment failed.",
  tooMany: "Too many attempts. Please wait a minute and try again.",
  sessionExpired: "Your session has expired. Please log in again.",
  processing:
    "We're confirming your payment. This can take a few minutes — no need to pay again. It will show on your account as soon as it is confirmed.",
};

export const DISABLED_RAZORPAY_CONFIG = Object.freeze({
  enabled: false,
  keyId: null,
  purposes: Object.freeze([]),
  topUp: null,
  brandName: "",
});

/* --------------------------------- helpers -------------------------------- */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const readToken = () => {
  try {
    return localStorage.getItem("authToken");
  } catch {
    return null;
  }
};

const isTokenExpired = (token) => {
  try {
    const payload = JSON.parse(atob(String(token).split(".")[1]));
    return !payload?.exp || payload.exp < Date.now() / 1000;
  } catch {
    return true;
  }
};

const makeError = (code, message, extra = {}) => ({ code, message, ...extra });

/** Turn an axios error into { code: "ERROR", message, httpStatus, serverCode }. */
const errorFromAxios = (err, fallback) => {
  const res = err?.response;
  const data = res?.data && typeof res.data === "object" ? res.data : {};
  let message = typeof data.message === "string" && data.message.trim() ? data.message : "";
  if (!message) {
    if (!res && err?.message === "Token expired") message = MSG.sessionExpired;
    else if (!res) message = MSG.network;
    else if (res.status === 429) message = MSG.tooMany;
    else message = fallback;
  }
  return makeError("ERROR", message, {
    httpStatus: res?.status || 0,
    serverCode: data.code || data.data?.code || null,
  });
};

const normaliseConfig = (data) => {
  if (!data || data.enabled !== true || !data.keyId) return DISABLED_RAZORPAY_CONFIG;
  const purposes = Array.isArray(data.purposes)
    ? data.purposes.filter((p) => typeof p === "string")
    : [];
  const minInr = Number(data.topUp?.minInr);
  const maxInr = Number(data.topUp?.maxInr);
  return Object.freeze({
    enabled: true,
    keyId: String(data.keyId),
    purposes: Object.freeze(purposes),
    topUp: Object.freeze({
      minInr: Number.isFinite(minInr) && minInr > 0 ? minInr : 300,
      maxInr: Number.isFinite(maxInr) && maxInr > 0 ? maxInr : 50000,
    }),
    brandName: typeof data.brandName === "string" ? data.brandName : "",
  });
};

/* ------------------------------ checkout.js -------------------------------- */

let scriptPromise = null;

/** Inject Razorpay's checkout.js once. Rejects on error/timeout (a later call retries). */
export function loadRazorpayScript({ timeoutMs = SCRIPT_TIMEOUT_MS } = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("Razorpay checkout needs a browser"));
  }
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (scriptPromise) return scriptPromise;

  const promise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SRC;
    script.async = true;
    script.setAttribute("data-razorpay-checkout", "true");

    let done = false;
    let timer = null;
    const finish = (error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      if (!error && window.Razorpay) {
        resolve(window.Razorpay);
        return;
      }
      try {
        script.remove();
      } catch {
        /* ignore */
      }
      reject(error || new Error("Razorpay checkout did not initialise"));
    };

    timer = setTimeout(
      () => finish(new Error("Timed out loading Razorpay checkout")),
      timeoutMs
    );
    script.onload = () => finish(null);
    script.onerror = () => finish(new Error("Could not load Razorpay checkout"));
    document.body.appendChild(script);
  });

  scriptPromise = promise;
  promise.catch(() => {
    if (scriptPromise === promise) scriptPromise = null;
  });
  return promise;
}

/* --------------------------------- config ---------------------------------- */

let configState = { token: null, value: null, expiresAt: 0, promise: null };

/** Cached config for the current login, or null if it still has to be fetched. */
export function peekRazorpayConfig() {
  const token = readToken();
  if (!token) return DISABLED_RAZORPAY_CONFIG;
  if (
    configState.token === token &&
    configState.value &&
    Date.now() < configState.expiresAt
  ) {
    return configState.value;
  }
  return null;
}

/** Forget the cached config (e.g. after the server said "disabled"). */
export function invalidateRazorpayConfig() {
  configState = { token: null, value: null, expiresAt: 0, promise: null };
}

/**
 * Server-side switch for online payment, cached per login token.
 * Never throws: any problem means { enabled: false, purposes: [] }.
 *
 * Uses a bare axios call (not the shared `api` instance) on purpose, so this
 * background probe can never trigger the global 401 -> logout/redirect.
 */
export function getRazorpayConfig({ force = false } = {}) {
  const token = readToken();
  if (!token || isTokenExpired(token)) return Promise.resolve(DISABLED_RAZORPAY_CONFIG);

  if (!force && configState.token === token) {
    if (configState.value && Date.now() < configState.expiresAt) {
      return Promise.resolve(configState.value);
    }
    if (configState.promise) return configState.promise;
  }

  const promise = axios
    .get(API_ENDPOINTS.razorpay.config, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      timeout: CONFIG_TIMEOUT_MS,
    })
    .then(
      (res) => ({
        value: res?.data?.success === false ? DISABLED_RAZORPAY_CONFIG : normaliseConfig(res?.data?.data),
        ok: true,
      }),
      () => ({ value: DISABLED_RAZORPAY_CONFIG, ok: false })
    )
    .then(({ value, ok }) => {
      if (configState.promise === promise) {
        configState = {
          token,
          value,
          expiresAt: Date.now() + (ok ? CONFIG_TTL_MS : CONFIG_ERROR_TTL_MS),
          promise: null,
        };
      }
      return value;
    });

  configState = { token, value: null, expiresAt: 0, promise };
  return promise;
}

/* ------------------------------ server calls ------------------------------- */

async function createCheckoutOrder(purpose, payload) {
  let res;
  try {
    res = await api.post(
      API_ENDPOINTS.razorpay.createOrder,
      { ...(payload || {}), purpose },
      { timeout: CREATE_ORDER_TIMEOUT_MS }
    );
  } catch (err) {
    throw errorFromAxios(err, MSG.createFailed);
  }
  const order = res?.data?.data;
  if (!res?.data?.success || !order?.orderId || !order?.amount) {
    throw makeError("ERROR", res?.data?.message || MSG.createFailed);
  }
  return order;
}

async function fetchPaymentStatus(orderId, { timeout = STATUS_TIMEOUT_MS } = {}) {
  const res = await api.get(API_ENDPOINTS.razorpay.status(orderId), {
    params: { refresh: 1 },
    timeout,
  });
  return res.data?.data || null;
}

const safeFetchStatus = async (orderId, opts) => {
  try {
    return await fetchPaymentStatus(orderId, opts);
  } catch {
    return null;
  }
};

/** Poll ?refresh=1 until the payment is settled or ~40s pass. Returns the last view seen. */
async function pollUntilSettled(orderId, initialView) {
  let view = initialView || null;
  const deadline = Date.now() + POLL_MAX_MS;
  while (!(view && SETTLED_STATUSES.has(view.status)) && Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);
    try {
      const next = await fetchPaymentStatus(orderId);
      if (next) view = next;
    } catch (err) {
      const status = err?.response?.status;
      // Not ours / not logged in: polling will not help.
      if (status === 401 || status === 403 || status === 404) break;
      // Network error, timeout, 5xx: keep trying until the deadline.
    }
  }
  return view;
}

/* ------------------------------ checkout window ---------------------------- */

const describeFailure = (error) => {
  const text = typeof error?.description === "string" ? error.description.trim() : "";
  return text || MSG.failed;
};

/** Open the Razorpay window. Resolves { type: "paid", response } or { type: "dismissed", failure }. */
function openCheckoutWindow(Razorpay, order, stage) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let lastFailure = "";
    const settle = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    try {
      const prefill = order.prefill || {};
      const rzp = new Razorpay({
        key: order.keyId || configState.value?.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency || "INR",
        name: order.name || "YesITryMe",
        description: order.description || "",
        prefill: {
          name: prefill.name || "",
          email: prefill.email || "",
          contact: prefill.contact || "",
        },
        notes: order.notes || {},
        theme: { color: BRAND_COLOR },
        handler: (response) => settle({ type: "paid", response: response || {} }),
        modal: {
          confirm_close: true,
          ondismiss: () => settle({ type: "dismissed", failure: lastFailure }),
        },
      });
      // A failed attempt keeps the window open so the user can retry there.
      rzp.on("payment.failed", (response) => {
        lastFailure = describeFailure(response?.error);
        stage(RAZORPAY_STAGES.FAILED_ATTEMPT, { message: lastFailure });
      });
      rzp.open();
    } catch {
      if (!settled) {
        settled = true;
        reject(makeError("ERROR", MSG.script));
      }
    }
  });
}

/* --------------------------------- public ---------------------------------- */

let checkoutInFlight = false;

/**
 * Create an order, open Razorpay, verify, and wait for fulfillment.
 * @param {{ purpose: string, payload?: object, onStage?: (stage: string, info?: object) => void }} opts
 * @returns {Promise<{ status: string, view: object|null, orderId: string }>}
 */
export async function payWithRazorpay({ purpose, payload = {}, onStage } = {}) {
  if (checkoutInFlight) throw makeError("ERROR", MSG.busy);
  checkoutInFlight = true;

  const stage = (name, info) => {
    try {
      if (typeof onStage === "function") onStage(name, info);
    } catch {
      /* a UI callback must never break the payment flow */
    }
  };

  try {
    stage(RAZORPAY_STAGES.CREATING);

    // Load checkout.js while the order is being created.
    const [scriptResult, orderResult] = await Promise.allSettled([
      loadRazorpayScript(),
      createCheckoutOrder(purpose, payload),
    ]);
    if (orderResult.status === "rejected") throw orderResult.reason;
    if (scriptResult.status === "rejected") throw makeError("ERROR", MSG.script);

    const Razorpay = scriptResult.value;
    const order = orderResult.value;
    const orderId = order.orderId;

    stage(RAZORPAY_STAGES.CHECKOUT_OPEN, { orderId });
    const outcome = await openCheckoutWindow(Razorpay, order, stage);

    if (outcome.type === "dismissed") {
      // The user closed the window. A UPI payment approved in another app may
      // still have gone through, so ask the server once before giving up.
      stage(RAZORPAY_STAGES.CHECKING, { orderId });
      const view = await safeFetchStatus(orderId, { timeout: DISMISS_CHECK_TIMEOUT_MS });
      if (view && (SETTLED_STATUSES.has(view.status) || IN_PROGRESS_STATUSES.has(view.status))) {
        let finalView = view;
        if (!SETTLED_STATUSES.has(view.status)) {
          stage(RAZORPAY_STAGES.CONFIRMING, { orderId });
          finalView = (await pollUntilSettled(orderId, view)) || view;
        }
        return { status: finalView.status, view: finalView, orderId };
      }
      if (outcome.failure) throw makeError("FAILED", outcome.failure, { orderId });
      throw makeError("DISMISSED", MSG.dismissed, { orderId });
    }

    // Razorpay says the payment succeeded. From here on we never reject:
    // the money may have moved, so the worst case is "still confirming".
    stage(RAZORPAY_STAGES.VERIFYING, { orderId });
    const response = outcome.response;
    let view = null;
    try {
      const res = await api.post(
        API_ENDPOINTS.razorpay.verify,
        {
          razorpay_order_id: response.razorpay_order_id || orderId,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
        },
        { timeout: VERIFY_TIMEOUT_MS }
      );
      view = res.data?.data || null;
    } catch {
      // Timeout / network / 5xx: the server (or the webhook) may still settle it.
      // 4xx (bad signature, not found): the status check below asks Razorpay directly.
      view = null;
    }

    if (!view || !SETTLED_STATUSES.has(view.status)) {
      stage(RAZORPAY_STAGES.CONFIRMING, { orderId });
      view = (await pollUntilSettled(orderId, view)) || view;
    }

    return { status: view?.status || "processing", view: view || null, orderId };
  } finally {
    checkoutInFlight = false;
  }
}

/** True when the result means the item was delivered (package active, wallet credited...). */
export const isPaymentFulfilled = (result) =>
  (result?.status || result?.view?.status) === "fulfilled";

/** Calm, user-facing text for a payment that is not fulfilled yet. */
export function pendingPaymentMessage(resultOrView) {
  const view = resultOrView?.view !== undefined ? resultOrView.view : resultOrView;
  const status = view?.status;
  if (
    view?.message &&
    (status === "needs_review" ||
      status === "paid" ||
      status === "fulfilling" ||
      status === "resolved")
  ) {
    return view.message;
  }
  return MSG.processing;
}
