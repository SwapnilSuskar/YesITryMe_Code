// Razorpay signature checks (HMAC-SHA256, hex). Both functions:
// - compare in constant time (crypto.timingSafeEqual on equal-length buffers),
// - return false (never throw) for missing, empty or malformed input.

import crypto from "node:crypto";

const HEX_SHA256 = /^[0-9a-f]{64}$/i;

const nonEmptyString = (value) => typeof value === "string" && value.length > 0;

// expected: Buffer (32 bytes). given: hex string from Razorpay.
const matchesHex = (expected, given) => {
  if (typeof given !== "string") return false;
  const candidate = given.trim();
  if (!HEX_SHA256.test(candidate)) return false;
  const actual = Buffer.from(candidate, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(expected, actual);
};

/**
 * Checkout handler signature: HMAC_SHA256(`${order_id}|${payment_id}`, key_secret).
 * @param {{ orderId: string, paymentId: string, signature: string, secret: string }} input
 * @returns {boolean}
 */
export const verifyCheckoutSignature = ({ orderId, paymentId, signature, secret } = {}) => {
  try {
    if (![orderId, paymentId, signature, secret].every(nonEmptyString)) return false;
    const expected = crypto
      .createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`, "utf8")
      .digest();
    return matchesHex(expected, signature);
  } catch {
    return false;
  }
};

/**
 * Webhook signature: HMAC_SHA256(raw request body bytes, webhook_secret).
 * rawBody must be the exact bytes Razorpay sent (a Buffer), not re-serialised JSON.
 * @param {{ rawBody: Buffer, signature: string, secret: string }} input
 * @returns {boolean}
 */
export const verifyWebhookSignature = ({ rawBody, signature, secret } = {}) => {
  try {
    if (!nonEmptyString(signature) || !nonEmptyString(secret)) return false;
    const isBytes = Buffer.isBuffer(rawBody) || rawBody instanceof Uint8Array;
    if (!isBytes || rawBody.length === 0) return false;
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
    return matchesHex(expected, signature);
  } catch {
    return false;
  }
};
