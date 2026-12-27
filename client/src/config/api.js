import axios from "axios";

// Use environment variable with fallback to Vercel URL
const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

// Create axios instance with default config
export const api = axios.create({
  baseURL: API_URL,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
});

// Helper to check if token is expired
const isTokenExpired = (token) => {
  if (!token) return true;

  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    const currentTime = Date.now() / 1000;
    return payload.exp < currentTime;
  } catch (error) {
    console.error("Error parsing token:", error);
    return true;
  }
};

// Add request interceptor to include auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("authToken");

    // Check if token is expired before making the request
    if (token && isTokenExpired(token)) {
      console.log("Token expired, clearing auth data...");
      localStorage.removeItem("authUser");
      localStorage.removeItem("authToken");
      localStorage.removeItem("adminSessionTimeout");

      // Reject the request to prevent unnecessary API calls
      return Promise.reject(new Error("Token expired"));
    }

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // If the data is FormData, remove the Content-Type header to let the browser set it
    if (config.data instanceof FormData) {
      delete config.headers["Content-Type"];
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Add response interceptor for better error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      console.log("🔒 401 Unauthorized - Token may be expired");

      // Clear stored auth data and redirect to login
      localStorage.removeItem("authUser");
      localStorage.removeItem("authToken");
      localStorage.removeItem("adminSessionTimeout");

      // Only redirect if we're not already on login page
      if (
        window.location.pathname !== "/login" &&
        window.location.pathname !== "/admin/login"
      ) {
        // Redirect silently without alert
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

export default api;

export const API_ENDPOINTS = {
  franchises: `${API_URL}/api/franchises`,
  base: API_URL,
  admin: {
    users: `${API_URL}/api/admin/users`,
    userDashboard: `${API_URL}/api/admin/users`,
    motivationQuotes: `${API_URL}/api/admin/motivation-quotes`,
    galleryImages: `${API_URL}/api/admin/gallery-images`,
    analytics: `${API_URL}/api/admin/analytics`,
    referrals: `${API_URL}/api/admin/referrals`,
    purchases: `${API_URL}/api/admin/purchases`,
    activationReport: `${API_URL}/api/admin/activations/report`,
    userActivate: `${API_URL}/api/admin/users/:id/activate`,
    userDeactivate: `${API_URL}/api/admin/users/:id/deactivate`,
    userKycApprove: `${API_URL}/api/admin/users/:id/kyc-approve`,
    userKycReject: `${API_URL}/api/admin/users/:id/kyc-reject`,
    userStatusUpdate: `${API_URL}/api/admin/users/:id/status`,
    withdrawalRequests: `${API_URL}/api/admin/withdrawal-requests`,
    approveWithdrawal: `${API_URL}/api/admin/withdrawal-requests/:requestId/approve`,
    rejectWithdrawal: `${API_URL}/api/admin/withdrawal-requests/:requestId/reject`,
    completeWithdrawal: `${API_URL}/api/admin/withdrawal-requests/:requestId/complete`,
  },
  auth: {
    signup: `${API_URL}/api/auth/signup`,
    login: `${API_URL}/api/auth/login`,
    sendOtp: `${API_URL}/api/auth/send-otp`,
    verifyOtp: `${API_URL}/api/auth/verify-otp`,
    checkMobile: `${API_URL}/api/auth/check-mobile`,
    referral: `${API_URL}/api/auth/referral`,
    forgotPasswordSendOtp: `${API_URL}/api/auth/forgot-password/send-otp`,
    forgotPasswordReset: `${API_URL}/api/auth/forgot-password/reset`,
    activeMotivationQuote: `${API_URL}/api/auth/motivation-quotes/active`,
    activeGalleryImages: `${API_URL}/api/auth/gallery-images/active`,
    adminSendOtp: `${API_URL}/api/auth/admin/send-otp`,
    adminLogin: `${API_URL}/api/auth/admin/login`,
    lookupSponsorById: `${API_URL}/api/auth/lookup-sponsor-by-id`,
    lookupSponsorByMobile: `${API_URL}/api/auth/lookup-sponsor-by-mobile`,
  },
  contact: {
    send: `${API_URL}/api/contact/send`,
  },
  packages: {
    available: `${API_URL}/api/packages/available`,
    purchase: `${API_URL}/api/packages/purchase`,
    purchases: `${API_URL}/api/packages/purchases`,
    commissionSummary: `${API_URL}/api/packages/commission/summary`,
    genealogy: `${API_URL}/api/packages/genealogy`,
    referrals: `${API_URL}/api/packages/referrals`,
    referralStats7Days: `${API_URL}/api/auth/referral-stats-7days`,
    downlineStats7Days: `${API_URL}/api/auth/downline-stats-7days`,
    totalPackageBuyers: `${API_URL}/api/auth/total-package-buyers`,
    referralTree: `${API_URL}/api/packages/referral-tree`,
    transactions: `${API_URL}/api/packages/commission/transactions`,
    topDownlinePerformers: `${API_URL}/api/auth/top-downline-performers`,
  },
  superPackages: {
    available: `${API_URL}/api/super-packages`,
    purchase: `${API_URL}/api/super-packages/purchase`,
    purchases: `${API_URL}/api/super-packages/purchases`,
    commissionSummary: `${API_URL}/api/super-packages/commission/summary`,
    genealogy: `${API_URL}/api/super-packages/genealogy`,
    referrals: `${API_URL}/api/super-packages/referrals`,
    referralTree: `${API_URL}/api/super-packages/referral-tree`,
    transactions: `${API_URL}/api/super-packages/commission/transactions`,
    paymentVerifications: `${API_URL}/api/super-packages/payments/verifications`,
    // Admin payment verification endpoints
    adminPaymentVerifications: `${API_URL}/api/super-packages/admin/payment-verifications`,
    updatePaymentVerificationStatus: `${API_URL}/api/super-packages/admin/payment-verifications`,
    // Super Package referral endpoints
    referralStats7Days: `${API_URL}/api/super-packages/referral-stats-7days`,
    downlineStats7Days: `${API_URL}/api/super-packages/downline-stats-7days`,
    totalSuperPackageBuyers: `${API_URL}/api/super-packages/total-super-package-buyers`,
  },
  funds: {
    userFunds: `${API_URL}/api/funds/user`,
    withdraw: `${API_URL}/api/funds/withdraw`,
    addFunds: `${API_URL}/api/funds/admin/add`,
    deductFunds: `${API_URL}/api/funds/admin/deduct`,
    allUsersWithFunds: `${API_URL}/api/funds/admin/users`,
    fundsSummary: `${API_URL}/api/funds/admin/summary`,
    topPerformers: `${API_URL}/api/auth/top-performers`,
  },
  specialIncome: {
    user: `${API_URL}/api/special-income/:userId`,
    withdraw: `${API_URL}/api/special-income/withdraw`,
    adminAll: `${API_URL}/api/special-income/admin/all`,
    adminSet: `${API_URL}/api/special-income`,
  },
  payout: {
    eligibility: `${API_URL}/api/payout/eligibility`,
    request: `${API_URL}/api/payout/request`,
    history: `${API_URL}/api/payout/history`,
    tdsHistory: `${API_URL}/api/payout/tds-history`,
    balance: `${API_URL}/api/payout/balance`,
    adminAll: `${API_URL}/api/payout/admin/all`,
    adminUpdateStatus: `${API_URL}/api/payout/admin/:payoutId/status`,
  },
  wallet: {
    userWallet: `${API_URL}/api/admin/users/:userId/wallet`,
    userWalletByMobile: `${API_URL}/api/admin/users/mobile/:mobile/wallet`,
    addMoney: `${API_URL}/api/admin/users/:userId/wallet/add`,
    deductMoney: `${API_URL}/api/admin/users/:userId/wallet/deduct`,
    addMoneyToSmartWallet: `${API_URL}/api/admin/users/:userId/smart-wallet/add`,
    deductMoneyFromSmartWallet: `${API_URL}/api/admin/users/:userId/smart-wallet/deduct`,
    transactions: `${API_URL}/api/admin/users/:userId/transactions`,
  },
  mlm: {
    level: `${API_URL}/api/mlm/level`,
    updateLevel: `${API_URL}/api/mlm/update-level`,
    teamStructure: `${API_URL}/api/mlm/team-structure`,
    usersByLevel: `${API_URL}/api/mlm/users/:level`,
    stats: `${API_URL}/api/mlm/stats`,
  },
  profile: {
    profilePhoto: `${API_URL}/api/auth/profile-photo`,
  },
  kyc: {
    submit: `${API_URL}/api/kyc/submit`,
    status: `${API_URL}/api/kyc/status`,
    adminApplications: `${API_URL}/api/kyc/admin/applications`,
    adminApplication: `${API_URL}/api/kyc/admin/applications`,
    adminApprove: `${API_URL}/api/kyc/admin/applications`,
    adminReject: `${API_URL}/api/kyc/admin/applications`,
    adminStats: `${API_URL}/api/kyc/admin/stats`,
  },
  payment: {
    submit: `${API_URL}/api/payment/submit`,
    status: `${API_URL}/api/payment/status`,
    adminVerifications: `${API_URL}/api/payment/admin/verifications`,
    adminVerification: `${API_URL}/api/payment/admin/verifications`,
    adminVerify: `${API_URL}/api/payment/admin/verifications`,
    adminReject: `${API_URL}/api/payment/admin/verifications`,
    adminStats: `${API_URL}/api/payment/admin/stats`,
  },
  notifications: {
    all: `${API_URL}/api/notifications`,
    stream: `${API_URL}/api/notifications/stream`,
    unreadCount: `${API_URL}/api/notifications/unread-count`,
    markAsRead: `${API_URL}/api/notifications/:notificationId/read`,
    markAllAsRead: `${API_URL}/api/notifications/mark-all-read`,
    delete: `${API_URL}/api/notifications/:notificationId`,
  },
  courses: {
    all: `${API_URL}/api/courses`,
    byId: `${API_URL}/api/courses/:courseId`,
    create: `${API_URL}/api/courses`,
    update: `${API_URL}/api/courses/:courseId`,
    delete: `${API_URL}/api/courses/:courseId`,
    addSection: `${API_URL}/api/courses/:courseId/sections`,
    updateSection: `${API_URL}/api/courses/:courseId/sections/:sectionIndex`,
    deleteSection: `${API_URL}/api/courses/:courseId/sections/:sectionIndex`,
    addLecture: `${API_URL}/api/courses/:courseId/sections/:sectionIndex/lectures`,
    updateLecture: `${API_URL}/api/courses/:courseId/sections/:sectionIndex/lectures/:lectureIndex`,
    deleteLecture: `${API_URL}/api/courses/:courseId/sections/:sectionIndex/lectures/:lectureIndex`,
  },
  courseContent: {
    all: `${API_URL}/api/course-content`,
    byId: `${API_URL}/api/course-content/:id`,
    byCourseId: `${API_URL}/api/course-content/course/:courseId`,
  },
  coins: {
    balance: `${API_URL}/api/coins/balance`,
    activationBonus: `${API_URL}/api/coins/activation-bonus`,
    withdraw: `${API_URL}/api/coins/withdraw`,
    transactions: `${API_URL}/api/coins/transactions`,
    adminUsers: `${API_URL}/api/coins/admin/users`,
    adminAdjust: `${API_URL}/api/coins/admin/adjust`,
    adminWithdrawals: `${API_URL}/api/coins/admin/withdrawals`,
    adminProcessWithdrawal: `${API_URL}/api/coins/admin/withdrawals/process`,
  },
  videoTasks: {
    list: `${API_URL}/api/video-tasks`,
    get: `${API_URL}/api/video-tasks/:videoId`,
    myEngagements: `${API_URL}/api/video-tasks/:videoId/my-engagements`,
    stats: `${API_URL}/api/video-tasks/:videoId/stats`,
    comments: `${API_URL}/api/video-tasks/:videoId/comments`,
    shareToken: `${API_URL}/api/video-tasks/:videoId/share-token`,
    sharedGet: `${API_URL}/api/video-tasks/shared/:token`,
    claim: `${API_URL}/api/video-tasks/:videoId/claim`,
    adminAll: `${API_URL}/api/video-tasks/admin/all`,
    adminUploadSignature: `${API_URL}/api/video-tasks/admin/upload-signature`,
    adminCompleteUpload: `${API_URL}/api/video-tasks/admin/complete-upload`,
    adminUpload: `${API_URL}/api/video-tasks/admin/upload`,
    adminAnalytics: `${API_URL}/api/video-tasks/admin/:videoId/analytics`,
    adminToggle: `${API_URL}/api/video-tasks/admin/:videoId/toggle`,
    adminDelete: `${API_URL}/api/video-tasks/admin/:videoId`,
  },
  services: {
    list: `${API_URL}/api/services`,
    request: `${API_URL}/api/services/request`,
    adminConfigs: `${API_URL}/api/services/admin/configs`,
    adminConfigByKey: `${API_URL}/api/services/admin/configs/:serviceKey`,
    adminCreate: `${API_URL}/api/services/admin/configs`,
    adminDelete: `${API_URL}/api/services/admin/configs/:serviceKey`,
    adminRequests: `${API_URL}/api/services/admin/requests`,
  },
  nominee: {
    get: `${API_URL}/api/nominee/:userId`,
    createOrUpdate: `${API_URL}/api/nominee/:userId`,
    delete: `${API_URL}/api/nominee/:userId`,
    adminAll: `${API_URL}/api/nominee/`,
  },
  recharge: {
    plans: `${API_URL}/api/recharge/plans`,
    detectCircle: `${API_URL}/api/recharge/detect-circle`,
    initiate: `${API_URL}/api/recharge/initiate`,
    status: `${API_URL}/api/recharge/status`,
    history: `${API_URL}/api/recharge/history`,
    walletTransactions: `${API_URL}/api/recharge/wallet/transactions`,
    walletTransfer: `${API_URL}/api/recharge/wallet/transfer`,
    adminAll: `${API_URL}/api/recharge/admin/all`,
    adminStats: `${API_URL}/api/recharge/admin/stats`,
    adminUpdate: `${API_URL}/api/recharge/admin/:rechargeId`,
    adminDelete: `${API_URL}/api/recharge/admin/:rechargeId`,
  },
  walletTopUp: {
    submit: `${API_URL}/api/wallet-topup/submit`,
    history: `${API_URL}/api/wallet-topup/history`,
    adminAll: `${API_URL}/api/wallet-topup/admin/all`,
    adminStats: `${API_URL}/api/wallet-topup/admin/stats`,
    adminGet: `${API_URL}/api/wallet-topup/admin/:id`,
    adminApprove: `${API_URL}/api/wallet-topup/admin/:id/approve`,
    adminReject: `${API_URL}/api/wallet-topup/admin/:id/reject`,
    adminDelete: `${API_URL}/api/wallet-topup/admin/:id`,
  },
  productOrders: {
    create: `${API_URL}/api/product-orders`,
    mine: `${API_URL}/api/product-orders/mine`,
    byId: (id) => `${API_URL}/api/product-orders/${id}`,
    paymentProof: (id) => `${API_URL}/api/product-orders/${id}/payment-proof`,
  },
  adminProductOrders: {
    list: `${API_URL}/api/admin/product-orders`,
    verify: (id) => `${API_URL}/api/admin/product-orders/${id}/verify`,
    reject: (id) => `${API_URL}/api/admin/product-orders/${id}/reject`,
    delete: (id) => `${API_URL}/api/admin/product-orders/${id}`,
  },
  // Shareable story images for WhatsApp Status / Instagram Story
  storyCard: {
    transaction: (txId) => `${API_URL}/api/story-card/transaction/${txId}`,
  },
  // Razorpay online payments. The server decides whether they are on
  // (GET config); with the flag off nothing on the client uses these.
  razorpay: {
    config: `${API_URL}/api/razorpay/config`,
    createOrder: `${API_URL}/api/razorpay/orders`,
    verify: `${API_URL}/api/razorpay/verify`,
    status: (orderId) =>
      `${API_URL}/api/razorpay/orders/${encodeURIComponent(orderId)}/status`,
    adminPayments: `${API_URL}/api/razorpay/admin/payments`,
    adminCheck: (id) =>
      `${API_URL}/api/razorpay/admin/payments/${encodeURIComponent(id)}/check`,
    adminResolve: (id) =>
      `${API_URL}/api/razorpay/admin/payments/${encodeURIComponent(id)}/resolve`,
  },
};
