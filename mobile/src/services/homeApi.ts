import { isAxiosError } from 'axios';

import { API_PATHS } from '@/config/api';
import { apiClient } from '@/services/apiClient';

export type DownlinePeriod = '1day' | '7days' | '15days' | 'month' | 'alltime';

export interface CommissionTransaction {
  _id?: string;
  amount: number;
  type?: string;
  status?: string;
  level?: number;
  incomeType?: string;
  packageName?: string;
  description?: string;
  createdAt?: string;
  date?: string;
}

export interface CommissionSummary {
  balance: number;
  activeIncome: number;
  passiveIncome: number;
  totalEarned: number;
  totalWithdrawn: number;
  transactions: CommissionTransaction[];
}

export interface SuperCommissionSummary {
  balance: number;
  activeIncome: number;
  passiveIncome: number;
  totalEarned: number;
  totalWithdrawn: number;
}

export interface PayoutBalanceResponse {
  success: boolean;
  balance: number;
  smartWalletBalance: number;
  isActiveMember: boolean;
}

export interface PayoutRecord {
  _id?: string;
  amount?: number;
  status?: string;
  requestDate?: string;
  createdAt?: string;
  paymentMethod?: string;
  netAmount?: number;
}

export interface PayoutHistoryResponse {
  success: boolean;
  payouts: PayoutRecord[];
}

export interface UserFunds {
  mobileFund: number;
  laptopFund: number;
  bikeFund: number;
  carFund: number;
  houseFund: number;
  travelFund: number;
  totalFunds: number;
}

export interface SpecialIncome {
  leaderShipFund: number;
  royaltyIncome: number;
  rewardIncome: number;
}

export interface MlmLevelSummary {
  mlmLevel: string;
  directActiveMembers: number;
  isActiveMember: boolean;
}

export interface DailyStatPoint {
  date: string;
  count: number;
  directCount: number;
  indirectCount: number;
}

export interface DownlineStatsResponse {
  data: DailyStatPoint[];
  totalUniqueBuyers: number;
  directBuyers: number;
  indirectBuyers: number;
  uniqueSuccessfulDownline: number;
  uniqueIndirectSuccessfulDownline: number;
}

export interface TopPerformer {
  userId: string;
  name: string;
  firstName?: string;
  lastName?: string;
  imageUrl?: string | null;
  status?: string;
  totalEarned: number;
  computedTotal: number;
}

export interface MotivationQuote {
  _id?: string;
  quote?: string;
  author?: string;
  category?: string;
  imageUrl?: string;
  uploadDate?: string;
}

export interface GalleryImage {
  _id?: string;
  title?: string;
  description?: string;
  imageUrl: string;
  category?: string;
  uploadDate?: string;
}

export interface ProductPricing {
  packageName: string;
  price: number;
  currency?: string;
  features?: string[];
  isPopular?: boolean;
}

export interface ProductImage {
  url: string;
  publicId?: string;
  isPrimary?: boolean;
}

export interface PublicProduct {
  _id: string;
  title: string;
  description?: string;
  category?: { _id?: string; name?: string } | string;
  pricing?: ProductPricing[];
  images?: ProductImage[];
  featured?: boolean;
  deliveryCharge?: number;
  status?: string;
}

export type NotificationType = 'activation' | 'commission' | 'system' | 'payment' | string;

export interface NotificationItem {
  _id: string;
  userId?: string;
  title: string;
  message: string;
  type: NotificationType;
  isRead: boolean;
  data?: Record<string, unknown>;
  createdAt: string;
  readAt?: string | null;
}

export interface NotificationsListResponse {
  notifications: NotificationItem[];
  unreadCount: number;
  hasMore: boolean;
}

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeStatPoints(raw: unknown): DailyStatPoint[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      date: typeof item.date === 'string' ? item.date : '',
      count: toNumber(item.count),
      directCount: toNumber(item.directCount),
      indirectCount: toNumber(item.indirectCount),
    }));
}

export async function getPackageCommissionSummary(): Promise<CommissionSummary> {
  const { data } = await apiClient.get<{
    success?: boolean;
    data?: Record<string, unknown>;
  }>(API_PATHS.packages.commissionSummary);

  const payload = data?.data ?? {};
  const transactions = Array.isArray(payload.transactions)
    ? (payload.transactions as CommissionTransaction[])
    : [];

  return {
    balance: toNumber(payload.balance),
    activeIncome: toNumber(payload.activeIncome),
    passiveIncome: toNumber(payload.passiveIncome),
    totalEarned: toNumber(payload.totalEarned),
    totalWithdrawn: toNumber(payload.totalWithdrawn),
    transactions,
  };
}

export async function getSuperPackageCommissionSummary(): Promise<SuperCommissionSummary> {
  const { data } = await apiClient.get<{
    success?: boolean;
    data?: Record<string, unknown>;
  }>(API_PATHS.superPackages.commissionSummary);

  const payload = data?.data ?? {};
  return {
    balance: toNumber(payload.balance),
    activeIncome: toNumber(payload.activeIncome),
    passiveIncome: toNumber(payload.passiveIncome),
    totalEarned: toNumber(payload.totalEarned),
    totalWithdrawn: toNumber(payload.totalWithdrawn),
  };
}

export async function getPayoutBalance(): Promise<PayoutBalanceResponse> {
  const { data } = await apiClient.get<Record<string, unknown>>(
    API_PATHS.payout.balance,
  );

  return {
    success: Boolean(data?.success),
    balance: toNumber(data?.balance),
    smartWalletBalance: toNumber(data?.smartWalletBalance),
    isActiveMember: Boolean(data?.isActiveMember),
  };
}

export async function getPayoutHistory(limit = 10): Promise<PayoutHistoryResponse> {
  const { data } = await apiClient.get<{
    success?: boolean;
    payouts?: PayoutRecord[];
  }>(API_PATHS.payout.history, {
    params: { limit },
  });

  return {
    success: Boolean(data?.success),
    payouts: Array.isArray(data?.payouts) ? data.payouts : [],
  };
}

export async function getUserFunds(userId: string): Promise<UserFunds> {
  const { data } = await apiClient.get<{
    success?: boolean;
    data?: Record<string, unknown>;
  }>(API_PATHS.funds.user(userId));

  const payload = data?.data ?? {};
  return {
    mobileFund: toNumber(payload.mobileFund),
    laptopFund: toNumber(payload.laptopFund),
    bikeFund: toNumber(payload.bikeFund),
    carFund: toNumber(payload.carFund),
    houseFund: toNumber(payload.houseFund),
    travelFund: toNumber(payload.travelFund),
    totalFunds: toNumber(payload.totalFunds),
  };
}

export async function getSpecialIncome(userId: string): Promise<SpecialIncome | null> {
  try {
    const { data } = await apiClient.get<{
      success?: boolean;
      data?: Record<string, unknown> | null;
    }>(API_PATHS.specialIncome.user(userId));

    if (!data?.data || typeof data.data !== 'object') {
      return null;
    }

    return {
      leaderShipFund: toNumber(data.data.leaderShipFund),
      royaltyIncome: toNumber(data.data.royaltyIncome),
      rewardIncome: toNumber(data.data.rewardIncome),
    };
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw error;
  }
}

export async function getMlmLevel(): Promise<MlmLevelSummary> {
  const { data } = await apiClient.get<{
    success?: boolean;
    data?: Record<string, unknown>;
  }>(API_PATHS.mlm.level);

  const payload = data?.data ?? {};
  return {
    mlmLevel: typeof payload.mlmLevel === 'string' ? payload.mlmLevel : 'Free',
    directActiveMembers: toNumber(payload.directActiveMembers),
    isActiveMember: Boolean(payload.isActiveMember),
  };
}

export async function getReferralStats7Days(): Promise<DailyStatPoint[]> {
  const { data } = await apiClient.get<{
    success?: boolean;
    data?: unknown;
  }>(API_PATHS.auth.referralStats7Days);

  return normalizeStatPoints(data?.data);
}

export async function getDownlineStats(
  period: DownlinePeriod = '7days',
): Promise<DownlineStatsResponse> {
  const { data } = await apiClient.get<{
    success?: boolean;
    data?: unknown;
    totalUniqueBuyers?: unknown;
    directBuyers?: unknown;
    indirectBuyers?: unknown;
    uniqueSuccessfulDownline?: unknown;
    uniqueIndirectSuccessfulDownline?: unknown;
  }>(API_PATHS.auth.downlineStats7Days, {
    params: { period },
  });

  return {
    data: normalizeStatPoints(data?.data),
    totalUniqueBuyers: toNumber(data?.totalUniqueBuyers),
    directBuyers: toNumber(data?.directBuyers),
    indirectBuyers: toNumber(data?.indirectBuyers),
    uniqueSuccessfulDownline: toNumber(data?.uniqueSuccessfulDownline),
    uniqueIndirectSuccessfulDownline: toNumber(
      data?.uniqueIndirectSuccessfulDownline,
    ),
  };
}

export async function getSuperPackageDownlineStats(
  period: DownlinePeriod = '7days',
): Promise<DownlineStatsResponse> {
  const { data } = await apiClient.get<{
    success?: boolean;
    data?: unknown;
    totalUniqueBuyers?: unknown;
    directBuyers?: unknown;
    indirectBuyers?: unknown;
  }>(API_PATHS.superPackages.downlineStats7Days, {
    params: { period },
  });

  return {
    data: normalizeStatPoints(data?.data),
    totalUniqueBuyers: toNumber(data?.totalUniqueBuyers),
    directBuyers: toNumber(data?.directBuyers),
    indirectBuyers: toNumber(data?.indirectBuyers),
    uniqueSuccessfulDownline: 0,
    uniqueIndirectSuccessfulDownline: 0,
  };
}

export async function getPackageCommissionTransactions(
  period: DownlinePeriod = 'month',
  limit = 1000,
): Promise<CommissionTransaction[]> {
  const { data } = await apiClient.get<{
    success?: boolean;
    data?: { transactions?: unknown };
  }>(API_PATHS.packages.commissionTransactions, {
    params: { limit, period },
  });

  const raw = data?.data?.transactions;
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw.filter((item): item is CommissionTransaction =>
    Boolean(item && typeof item === 'object'),
  );
}

export async function getTopPerformers(): Promise<TopPerformer[]> {
  const { data } = await apiClient.get<{
    success?: boolean;
    data?: { topEarners?: unknown };
  }>(API_PATHS.auth.topPerformers);

  const rawList = data?.data?.topEarners;
  if (!Array.isArray(rawList)) {
    return [];
  }

  return rawList
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const firstName = typeof item.firstName === 'string' ? item.firstName : undefined;
      const lastName = typeof item.lastName === 'string' ? item.lastName : undefined;
      const userId = typeof item.userId === 'string' ? item.userId : '';
      const fallbackName = [firstName, lastName].filter(Boolean).join(' ').trim() || userId;
      return {
        userId,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : fallbackName,
        firstName,
        lastName,
        imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl : null,
        status: typeof item.status === 'string' ? item.status : 'free',
        totalEarned: toNumber(item.totalEarned),
        computedTotal: toNumber(item.computedTotal),
      };
    });
}

export async function getActiveMotivationQuotes(): Promise<MotivationQuote[]> {
  const { data } = await apiClient.get<{
    quote?: MotivationQuote | null;
    quotes?: MotivationQuote[];
  }>(API_PATHS.auth.activeMotivationQuote);

  if (Array.isArray(data?.quotes) && data.quotes.length > 0) {
    return data.quotes.filter(
      (q): q is MotivationQuote => Boolean(q && (q.quote?.trim() || q.imageUrl?.trim())),
    );
  }

  if (data?.quote && (data.quote.quote?.trim() || data.quote.imageUrl?.trim())) {
    return [data.quote];
  }

  return [];
}

export async function getActiveGalleryImages(): Promise<GalleryImage[]> {
  const { data } = await apiClient.get<
    GalleryImage[] | { images?: GalleryImage[]; data?: GalleryImage[] }
  >(API_PATHS.auth.activeGalleryImages);

  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.images)
      ? data.images
      : Array.isArray(data?.data)
        ? data.data
        : [];

  return list.filter(
    (img): img is GalleryImage =>
      Boolean(img && typeof img.imageUrl === 'string' && img.imageUrl.trim().length > 0),
  );
}

export async function getFeaturedProducts(limit = 6): Promise<PublicProduct[]> {
  const featuredRes = await apiClient.get<{
    success?: boolean;
    data?: PublicProduct[];
  }>(API_PATHS.shop.products, {
    params: { limit, featured: true },
  });

  const featuredList = Array.isArray(featuredRes.data?.data)
    ? featuredRes.data.data
    : [];

  if (featuredList.length > 0) {
    return featuredList;
  }

  const fallbackRes = await apiClient.get<{
    success?: boolean;
    data?: PublicProduct[];
  }>(API_PATHS.shop.products, {
    params: { limit },
  });

  return Array.isArray(fallbackRes.data?.data) ? fallbackRes.data.data : [];
}

export async function getNotifications(
  limit = 20,
  skip = 0,
): Promise<NotificationsListResponse> {
  const { data } = await apiClient.get<{
    data?: {
      notifications?: NotificationItem[];
      unreadCount?: number;
      hasMore?: boolean;
    };
  }>(API_PATHS.notifications.list, {
    params: { limit, skip },
  });

  const payload = data?.data;
  const notifications = Array.isArray(payload?.notifications)
    ? payload.notifications
    : [];

  return {
    notifications,
    unreadCount: toNumber(payload?.unreadCount),
    hasMore: Boolean(payload?.hasMore),
  };
}

export async function getUnreadNotificationCount(): Promise<number> {
  const { data } = await apiClient.get<{
    data?: { unreadCount?: number };
  }>(API_PATHS.notifications.unreadCount);

  return toNumber(data?.data?.unreadCount);
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiClient.patch(API_PATHS.notifications.markAllRead);
}

export async function markNotificationRead(id: string): Promise<void> {
  await apiClient.patch(API_PATHS.notifications.markRead(id));
}

export async function deleteNotification(id: string): Promise<void> {
  await apiClient.delete(API_PATHS.notifications.remove(id));
}
