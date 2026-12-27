const DEFAULT_API_URL = 'http://localhost:5000';

function resolveApiUrl(): string {
  const raw =
    typeof process !== 'undefined' && process.env
      ? process.env.EXPO_PUBLIC_API_URL
      : undefined;

  if (!raw || !raw.trim()) {
    return DEFAULT_API_URL;
  }

  return raw.trim().replace(/\/+$/, '');
}

export const API_URL = resolveApiUrl();

export const API_PATHS = {
  auth: {
    login: '/api/auth/login',
    signup: '/api/auth/signup',
    checkMobile: '/api/auth/check-mobile',
    sendOtp: '/api/auth/send-otp',
    verifyOtp: '/api/auth/verify-otp',
    referral: (code: string) => `/api/auth/referral/${encodeURIComponent(code)}`,
    lookupSponsorById: '/api/auth/lookup-sponsor-by-id',
    lookupSponsorByMobile: '/api/auth/lookup-sponsor-by-mobile',
    forgotPasswordSendOtp: '/api/auth/forgot-password/send-otp',
    forgotPasswordReset: '/api/auth/forgot-password/reset',
    profilePhoto: '/api/auth/profile-photo',
    topPerformers: '/api/auth/top-performers',
    topDownlinePerformers: '/api/auth/top-downline-performers',
    referralStats7Days: '/api/auth/referral-stats-7days',
    downlineStats7Days: '/api/auth/downline-stats-7days',
    totalPackageBuyers: '/api/auth/total-package-buyers',
    activeMotivationQuote: '/api/auth/motivation-quotes/active',
    activeGalleryImages: '/api/auth/gallery-images/active',
  },
  notifications: {
    list: '/api/notifications',
    unreadCount: '/api/notifications/unread-count',
    markAllRead: '/api/notifications/mark-all-read',
    markRead: (id: string) => `/api/notifications/${encodeURIComponent(id)}/read`,
    remove: (id: string) => `/api/notifications/${encodeURIComponent(id)}`,
  },
  mlm: {
    level: '/api/mlm/level',
    updateLevel: '/api/mlm/update-level',
    teamStructure: '/api/mlm/team-structure',
  },
  payout: {
    eligibility: '/api/payout/eligibility',
    request: '/api/payout/request',
    history: '/api/payout/history',
    tdsHistory: '/api/payout/tds-history',
    balance: '/api/payout/balance',
  },
  funds: {
    user: (userId: string) => `/api/funds/user/${encodeURIComponent(userId)}`,
    withdraw: '/api/funds/withdraw',
  },
  specialIncome: {
    user: (userId: string) => `/api/special-income/${encodeURIComponent(userId)}`,
    withdraw: '/api/special-income/withdraw',
  },
  walletTopUp: {
    submit: '/api/wallet-topup/submit',
    history: '/api/wallet-topup/history',
  },
  coins: {
    balance: '/api/coins/balance',
    activationBonus: '/api/coins/activation-bonus',
    withdraw: '/api/coins/withdraw',
    transactions: '/api/coins/transactions',
  },
  packages: {
    purchases: '/api/packages/purchases',
    commissionSummary: '/api/packages/commission/summary',
    commissionTransactions: '/api/packages/commission/transactions',
    referrals: '/api/packages/referrals',
    referralTree: '/api/packages/referral-tree',
    genealogy: '/api/packages/genealogy',
  },
  superPackages: {
    purchases: '/api/super-packages/purchases',
    commissionSummary: '/api/super-packages/commission/summary',
    commissionTransactions: '/api/super-packages/commission/transactions',
    referralStats7Days: '/api/super-packages/referral-stats-7days',
    downlineStats7Days: '/api/super-packages/downline-stats-7days',
    totalSuperPackageBuyers: '/api/super-packages/total-super-package-buyers',
  },
  razorpay: {
    config: '/api/razorpay/config',
    createOrder: '/api/razorpay/orders',
    verify: '/api/razorpay/verify',
    status: (orderId: string) =>
      `/api/razorpay/orders/${encodeURIComponent(orderId)}/status`,
  },
  recharge: {
    plans: '/api/recharge/plans',
    detectCircle: '/api/recharge/detect-circle',
    initiate: '/api/recharge/initiate',
    status: (id: string) => `/api/recharge/status/${encodeURIComponent(id)}`,
    history: '/api/recharge/history',
    walletTransactions: '/api/recharge/wallet/transactions',
    walletTransfer: '/api/recharge/wallet/transfer',
  },
  shop: {
    categories: '/api/categories/active',
    products: '/api/products/public',
    productCategories: '/api/products/categories',
    productById: (id: string) => `/api/products/${encodeURIComponent(id)}`,
    config: '/api/product-orders/config',
    createOrder: '/api/product-orders',
    paymentProof: (id: string) =>
      `/api/product-orders/${encodeURIComponent(id)}/payment-proof`,
    myOrders: '/api/product-orders/mine',
    orderById: (id: string) => `/api/product-orders/${encodeURIComponent(id)}`,
  },
  videoTasks: {
    list: '/api/video-tasks',
    byId: (id: string) => `/api/video-tasks/${encodeURIComponent(id)}`,
    myEngagements: (id: string) =>
      `/api/video-tasks/${encodeURIComponent(id)}/my-engagements`,
    stats: (id: string) => `/api/video-tasks/${encodeURIComponent(id)}/stats`,
    comments: (id: string) =>
      `/api/video-tasks/${encodeURIComponent(id)}/comments`,
    shareToken: (id: string) =>
      `/api/video-tasks/${encodeURIComponent(id)}/share-token`,
    claim: (id: string) => `/api/video-tasks/${encodeURIComponent(id)}/claim`,
  },
  kyc: {
    submit: '/api/kyc/submit',
    status: '/api/kyc/status',
  },
  nominee: {
    byUser: (userId: string) => `/api/nominee/${encodeURIComponent(userId)}`,
  },
  contact: {
    send: '/api/contact/send',
  },
} as const;
