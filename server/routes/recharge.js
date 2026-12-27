import express from "express";
import {
  fetchRechargePlans,
  detectCircle,
  initiateRecharge,
  checkRechargeStatus,
  getRechargeHistory,
  getRechargeWalletTransactions,
  transferRechargeBalance,
  getAllRecharges,
  getRechargeStats,
  updateRecharge,
  deleteRecharge,
  runRechargeReconcile,
} from "../controllers/rechargeController.js";
import { protect } from "../middleware/authMiddleware.js";
import { admin } from "../middleware/authMiddleware.js";

const router = express.Router();

// Scheduled reconcile job (Vercel Cron sends GET). No user login: the
// handler requires "Authorization: Bearer <CRON_SECRET>". Registered first
// so no parameterised route can match it.
router.get("/cron/reconcile", runRechargeReconcile);
router.post("/cron/reconcile", runRechargeReconcile);

// Protected user routes
router.get("/plans", protect, fetchRechargePlans);
router.get("/detect-circle", protect, detectCircle);
router.post("/initiate", protect, initiateRecharge);
router.get("/status/:rechargeId", protect, checkRechargeStatus);
router.get("/history", protect, getRechargeHistory);
router.get("/wallet/transactions", protect, getRechargeWalletTransactions);
router.post("/wallet/transfer", protect, transferRechargeBalance);

// Admin routes
router.get("/admin/all", protect, admin, getAllRecharges);
router.get("/admin/stats", protect, admin, getRechargeStats);
router.put("/admin/:rechargeId", protect, admin, updateRecharge);
router.delete("/admin/:rechargeId", protect, admin, deleteRecharge);

export default router;

