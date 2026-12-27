// Razorpay settings.
//
// Everything is read from process.env at CALL time (never at import time), so
// tests and Vercel env changes work without code changes, and importing this
// file never throws when the keys are missing.
//
// Two separate switches:
//   - "configured": key id + key secret are set. Needed to talk to Razorpay at all
//     (verify, webhook, status checks, reconcile). Payments that were already
//     started keep finishing as long as the keys stay configured.
//   - "enabled": RAZORPAY_ENABLED=true AND configured. Needed to START a new
//     payment (create an order). Off by default, so production keeps the manual
//     UPI + screenshot flow until someone flips the flag.

export const RAZORPAY_PURPOSES = Object.freeze([
  "package",
  "super_package",
  "wallet_topup",
  "product_order",
]);

// Short codes used in Razorpay order receipts (receipt max 40 chars).
export const RAZORPAY_PURPOSE_CODES = Object.freeze({
  package: "PKG",
  super_package: "SPK",
  wallet_topup: "TOP",
  product_order: "PRD",
});

const readBool = (value) => String(value ?? "").trim().toLowerCase() === "true";

const readPositiveInt = (name, fallback) => {
  const n = parseInt(String(process.env[name] ?? "").trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const readList = (name) =>
  String(process.env[name] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Current Razorpay settings.
 * @returns {{
 *   flag: boolean, configured: boolean, enabled: boolean,
 *   keyId: string, keySecret: string, webhookSecret: string,
 *   purposes: string[], allowedUserIds: string[],
 *   apiTimeoutMs: number, orderReuseMs: number,
 *   topUpMinInr: number, topUpMaxInr: number,
 *   brandName: string,
 *   fulfillLeaseMs: number, maxFulfillAttempts: number,
 *   reconcileLimit: number, reconcileBudgetMs: number,
 *   providerCheckIntervalMs: number, createdOrderMaxAgeMs: number,
 * }}
 */
export const getRazorpaySettings = () => {
  const keyId = String(process.env.RAZORPAY_KEY_ID ?? "").trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET ?? "").trim();
  const webhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET ?? "").trim();
  const flag = readBool(process.env.RAZORPAY_ENABLED);
  const configured = Boolean(keyId && keySecret);

  const purposesEnv = readList("RAZORPAY_PURPOSES");
  const purposes = (purposesEnv.length ? purposesEnv : RAZORPAY_PURPOSES).filter(
    (p) => RAZORPAY_PURPOSES.includes(p)
  );

  return {
    flag,
    configured,
    enabled: flag && configured,
    keyId,
    keySecret,
    webhookSecret,
    purposes,
    // Optional soft-launch allowlist (user ids like YITM00001372). Empty = everyone.
    allowedUserIds: readList("RAZORPAY_ALLOWED_USER_IDS"),
    // Timeout for one Razorpay API call. Vercel functions stop at ~10s.
    apiTimeoutMs: readPositiveInt("RAZORPAY_API_TIMEOUT_MS", 5000),
    // Re-use an unpaid order for the same user + item + amount within this window.
    orderReuseMs: readPositiveInt("RAZORPAY_ORDER_REUSE_MINUTES", 30) * 60 * 1000,
    // Wallet top-up limits (rupees). The manual flow's minimum is also 300.
    topUpMinInr: readPositiveInt("RAZORPAY_TOPUP_MIN_INR", 300),
    topUpMaxInr: readPositiveInt("RAZORPAY_TOPUP_MAX_INR", 50000),
    brandName: String(process.env.RAZORPAY_BRAND_NAME ?? "").trim() || "YesITryMe",
    // A fulfillment claim expires after this long, so a crashed/timed-out run can be resumed.
    fulfillLeaseMs: readPositiveInt("RAZORPAY_FULFILL_LEASE_MS", 60000),
    // After this many fulfillment attempts the payment goes to admin review.
    maxFulfillAttempts: readPositiveInt("RAZORPAY_MAX_FULFILL_ATTEMPTS", 5),
    // Reconcile cron: items per run and time budget (keep below the function limit).
    reconcileLimit: readPositiveInt("RAZORPAY_RECONCILE_LIMIT", 20),
    reconcileBudgetMs: readPositiveInt("RAZORPAY_RECONCILE_BUDGET_MS", 6000),
    // Minimum gap between two Razorpay status checks of the same unpaid order.
    providerCheckIntervalMs: readPositiveInt("RAZORPAY_STATUS_CHECK_INTERVAL_MS", 120000),
    // Unpaid orders older than this are checked one last time, then marked expired.
    createdOrderMaxAgeMs: readPositiveInt("RAZORPAY_ORDER_MAX_AGE_HOURS", 48) * 60 * 60 * 1000,
  };
};

/**
 * Can this user START a new payment for this purpose right now?
 * @param {string} purpose
 * @param {string} userId
 * @param {ReturnType<typeof getRazorpaySettings>} [settings]
 */
export const isPurposeEnabledForUser = (purpose, userId, settings = getRazorpaySettings()) => {
  if (!settings.enabled) return false;
  if (!settings.purposes.includes(purpose)) return false;
  if (settings.allowedUserIds.length && !settings.allowedUserIds.includes(String(userId || ""))) {
    return false;
  }
  return true;
};
