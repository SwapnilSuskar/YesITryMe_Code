import express from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import {
  adminCheckRazorpayPayment,
  adminListRazorpayPayments,
  adminResolveRazorpayPayment,
  createRazorpayOrder,
  getRazorpayConfig,
  getRazorpayOrderStatus,
  razorpayWebhook,
  runRazorpayReconcile,
  verifyRazorpayPayment,
} from "../controllers/razorpayController.js";
import { admin, protect } from "../middleware/authMiddleware.js";

const router = express.Router();

// Creating a Razorpay order is an API call to Razorpay: keep one account from
// hammering it (double clicks, scripts). Runs after protect, so it is per user.
// Best effort: the in-memory store is per server instance.
const razorpayOrderRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  message: {
    success: false,
    message: "Too many payment attempts. Please wait a minute and try again.",
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.user ? `rzp-order:${req.user.userId}` : ipKeyGenerator(req.ip || "")),
});

// No login on these two, registered first so nothing below can match them:
// - webhook: Razorpay calls it; checked with the X-Razorpay-Signature HMAC over
//   the raw body (express.raw is mounted for this path in index.js). Never IP-limited.
// - cron: the scheduler sends "Authorization: Bearer <CRON_SECRET>".
router.post("/webhook", razorpayWebhook);
router.get("/cron/reconcile", runRazorpayReconcile);
router.post("/cron/reconcile", runRazorpayReconcile);

// Admin
router.get("/admin/payments", protect, admin, adminListRazorpayPayments);
router.post("/admin/payments/:id/check", protect, admin, adminCheckRazorpayPayment);
router.patch("/admin/payments/:id/resolve", protect, admin, adminResolveRazorpayPayment);

// Logged-in users
router.get("/config", protect, getRazorpayConfig);
router.post("/orders", protect, razorpayOrderRateLimit, createRazorpayOrder);
router.post("/verify", protect, verifyRazorpayPayment);
router.get("/orders/:orderId/status", protect, getRazorpayOrderStatus);

export default router;
