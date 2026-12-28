import express from 'express';
import { 
  getUserFunds, 
  addFundsToUser, 
  deductFundsFromUser, 
  getAllUsersWithFunds, 
  getFundsSummary,
  requestFundWithdrawal
} from '../controllers/fundsController.js';
import { admin, protect } from '../middleware/authMiddleware.js';

const router = express.Router();

// Apply authentication middleware to all routes
router.use(protect);
// router.use(admin);

// Get funds for a specific user
router.get('/user/:userId', getUserFunds);

// User fund withdrawal request
router.post('/withdraw', requestFundWithdrawal);

// Admin routes
router.post('/admin/add', admin, addFundsToUser);
router.post('/admin/deduct', admin, deductFundsFromUser);
router.get('/admin/users', admin, getAllUsersWithFunds);
router.get('/admin/summary', admin, getFundsSummary);

export default router; 