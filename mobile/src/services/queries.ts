export const queryKeys = {
  notifications: {
    all: ['notifications'] as const,
    list: (params?: Record<string, unknown>) =>
      ['notifications', 'list', params ?? {}] as const,
    unreadCount: ['notifications', 'unreadCount'] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    motivationQuote: ['dashboard', 'motivationQuote'] as const,
    galleryImages: ['dashboard', 'galleryImages'] as const,
    topPerformers: ['dashboard', 'topPerformers'] as const,
    topDownlinePerformers: ['dashboard', 'topDownlinePerformers'] as const,
    referralStats7Days: ['dashboard', 'referralStats7Days'] as const,
    downlineStats7Days: ['dashboard', 'downlineStats7Days'] as const,
    totalPackageBuyers: ['dashboard', 'totalPackageBuyers'] as const,
    packageSummary: ['dashboard', 'packageSummary'] as const,
    superPackageSummary: ['dashboard', 'superPackageSummary'] as const,
    superReferralStats7Days: ['dashboard', 'superReferralStats7Days'] as const,
    superDownlineStats7Days: ['dashboard', 'superDownlineStats7Days'] as const,
    totalSuperPackageBuyers: ['dashboard', 'totalSuperPackageBuyers'] as const,
    packageCommissionTransactions: (period: string) =>
      ['dashboard', 'packageCommissionTransactions', period] as const,
    mlmLevel: ['dashboard', 'mlmLevel'] as const,
  },
  wallet: {
    all: ['wallet'] as const,
    balance: ['wallet', 'balance'] as const,
    funds: (userId: string) => ['wallet', 'funds', userId] as const,
    specialIncome: (userId: string) =>
      ['wallet', 'specialIncome', userId] as const,
    topUpHistory: (params?: Record<string, unknown>) =>
      ['wallet', 'topUpHistory', params ?? {}] as const,
    rechargeTransactions: (params?: Record<string, unknown>) =>
      ['wallet', 'rechargeTransactions', params ?? {}] as const,
  },
  coins: {
    all: ['coins'] as const,
    balance: ['coins', 'balance'] as const,
    transactions: (params?: Record<string, unknown>) =>
      ['coins', 'transactions', params ?? {}] as const,
  },
  payouts: {
    all: ['payouts'] as const,
    eligibility: ['payouts', 'eligibility'] as const,
    history: (params?: Record<string, unknown>) =>
      ['payouts', 'history', params ?? {}] as const,
  },
  tds: {
    all: ['tds'] as const,
    history: (params?: Record<string, unknown>) =>
      ['tds', 'history', params ?? {}] as const,
  },
  recharge: {
    all: ['recharge'] as const,
    plans: (params?: Record<string, unknown>) =>
      ['recharge', 'plans', params ?? {}] as const,
    circle: (mobile: string) => ['recharge', 'circle', mobile] as const,
    history: (params?: Record<string, unknown>) =>
      ['recharge', 'history', params ?? {}] as const,
    status: (id: string) => ['recharge', 'status', id] as const,
  },
  shop: {
    all: ['shop'] as const,
    config: ['shop', 'config'] as const,
    categories: ['shop', 'categories'] as const,
    productCategories: ['shop', 'productCategories'] as const,
    products: (params?: Record<string, unknown>) =>
      ['shop', 'products', params ?? {}] as const,
    productById: (id: string) => ['shop', 'product', id] as const,
  },
  orders: {
    all: ['orders'] as const,
    mine: (params?: Record<string, unknown>) =>
      ['orders', 'mine', params ?? {}] as const,
    byId: (id: string) => ['orders', 'detail', id] as const,
  },
  tasks: {
    all: ['tasks'] as const,
    list: (params?: Record<string, unknown>) =>
      ['tasks', 'list', params ?? {}] as const,
    byId: (id: string) => ['tasks', 'detail', id] as const,
    myEngagements: (id: string) => ['tasks', 'engagements', id] as const,
    stats: (id: string) => ['tasks', 'stats', id] as const,
    comments: (id: string) => ['tasks', 'comments', id] as const,
  },
  team: {
    all: ['team'] as const,
    mlmLevel: ['team', 'mlmLevel'] as const,
    structure: ['team', 'structure'] as const,
    referrals: (params?: Record<string, unknown>) =>
      ['team', 'referrals', params ?? {}] as const,
    referralTree: ['team', 'referralTree'] as const,
    genealogy: ['team', 'genealogy'] as const,
    packagePurchases: ['team', 'packagePurchases'] as const,
    superPackagePurchases: ['team', 'superPackagePurchases'] as const,
    packageCommissions: (params?: Record<string, unknown>) =>
      ['team', 'packageCommissions', params ?? {}] as const,
    superPackageCommissions: (params?: Record<string, unknown>) =>
      ['team', 'superPackageCommissions', params ?? {}] as const,
  },
  kyc: {
    all: ['kyc'] as const,
    status: ['kyc', 'status'] as const,
  },
  nominee: {
    all: ['nominee'] as const,
    byUser: (userId: string) => ['nominee', 'byUser', userId] as const,
  },
  razorpayConfig: ['razorpay', 'config'] as const,
} as const;
