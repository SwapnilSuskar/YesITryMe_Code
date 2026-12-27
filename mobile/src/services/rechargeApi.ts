import { isAxiosError } from 'axios';

import { API_PATHS } from '@/config/api';
import type { RechargeStatus, RechargeType } from '@/constants/recharge';
import { apiClient } from '@/services/apiClient';

export interface RechargePlan {
  amount: number;
  price?: number;
  rechargeAmount?: number;
  validity?: string;
  benefits?: string;
  description?: string;
  planId?: string;
  name?: string;
  category?: string;
}

export interface FetchPlansParams {
  mobileNumber: string;
  operator: string;
  /** Numeric circle code (e.g. "4", "17", "16") */
  circle: string;
  circleLabel?: string;
  circleCode?: string;
  circleNumeric?: string;
}

export interface FetchPlansResponse {
  success: boolean;
  data: RechargePlan[];
  message?: string;
  source?: string;
}

export interface WalletBalanceResponse {
  success: boolean;
  balance: number;
  smartWalletBalance: number;
  isActiveMember: boolean;
}

export interface KycStatusData {
  _id?: string;
  status?: 'pending' | 'approved' | 'rejected' | string;
  rejectionReason?: string;
  approvedAt?: string;
}

export interface KycStatusResponse {
  success: boolean;
  data?: KycStatusData;
  message?: string;
}

export interface InitiateRechargePayload {
  mobileNumber: string;
  operator: string;
  /** Numeric code for prepaid; automatically forced to 'NA' for postpaid & dth */
  circle: string;
  amount: number;
  rechargeType: RechargeType;
  planId?: string;
  planDescription?: string;
  paymentMethod: 'wallet';
  billDetails?: Record<string, unknown>;
}

export interface InitiateRechargeData {
  rechargeId: string;
  status: RechargeStatus;
  originalAmount: number;
  discountAmount: number;
  netAmount: number;
  discountApplied: boolean;
}

export interface InitiateRechargeResponse {
  success: boolean;
  message?: string;
  error?: string;
  data?: InitiateRechargeData;
}

export interface RechargeRecord {
  _id: string;
  userId?: string;
  mobileNumber: string;
  operator: string;
  operatorCode?: string;
  circle?: string;
  rechargeType: RechargeType;
  amount: number;
  netAmount?: number;
  discountAmount?: number;
  discountPercentage?: number;
  discountApplied?: boolean;
  activeMemberSnapshot?: boolean;
  planId?: string;
  planDescription?: string;
  aiTopUpOrderId?: string;
  aiTopUpTransactionId?: string;
  status: RechargeStatus;
  rechargeBonusGranted?: boolean;
  rechargeBonusCoins?: number;
  failureReason?: string;
  refundReason?: string;
  refundTransactionId?: string;
  paymentCompletedAt?: string;
  rechargeInitiatedAt?: string;
  rechargeCompletedAt?: string;
  refundedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface RechargeStatusResponse {
  success: boolean;
  data?: RechargeRecord;
  message?: string;
}

export interface RechargeHistoryParams {
  page?: number;
  limit?: number;
  status?: 'all' | RechargeStatus;
}

export interface RechargeHistoryPagination {
  current: number;
  total: number;
  totalRecords: number;
}

export interface RechargeHistoryResponse {
  success: boolean;
  data: {
    recharges: RechargeRecord[];
    pagination: RechargeHistoryPagination;
  };
  message?: string;
}

/**
 * Recharge provider calls can take up to ~45s plus brief recovery status checks.
 * Keep a generous timeout on initiate only, and never auto-retry it.
 */
const INITIATE_TIMEOUT_MS = 65_000;

export async function fetchWalletBalance(): Promise<WalletBalanceResponse> {
  const response = await apiClient.get<WalletBalanceResponse>(
    API_PATHS.payout.balance,
  );
  const data = response.data;
  return {
    success: Boolean(data?.success),
    balance: typeof data?.balance === 'number' ? data.balance : 0,
    smartWalletBalance:
      typeof data?.smartWalletBalance === 'number'
        ? data.smartWalletBalance
        : typeof data?.balance === 'number'
          ? data.balance
          : 0,
    isActiveMember: Boolean(data?.isActiveMember),
  };
}

/**
 * Returns null when the user has not submitted KYC yet (server returns 404).
 */
export async function fetchKycStatus(): Promise<KycStatusData | null> {
  try {
    const response = await apiClient.get<KycStatusResponse>(API_PATHS.kyc.status);
    if (response.data?.success && response.data.data) {
      return response.data.data;
    }
    return null;
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * Fetch prepaid plans. Gracefully returns an empty list when provider has no catalog.
 */
export async function fetchRechargePlans(
  params: FetchPlansParams,
): Promise<FetchPlansResponse> {
  const response = await apiClient.get<FetchPlansResponse>(
    API_PATHS.recharge.plans,
    {
      params: {
        mobileNumber: params.mobileNumber,
        operator: params.operator,
        circle: params.circle,
        rechargeType: 'prepaid',
        ...(params.circleLabel ? { circleLabel: params.circleLabel } : {}),
        ...(params.circleCode ? { circleCode: params.circleCode } : {}),
        ...(params.circleNumeric ? { circleNumeric: params.circleNumeric } : {}),
      },
    },
  );

  const rawList = Array.isArray(response.data?.data) ? response.data.data : [];
  const normalized: RechargePlan[] = [];
  rawList.forEach((item, idx) => {
    const numericAmount = Number(
      item.amount ?? item.price ?? item.rechargeAmount ?? 0,
    );
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return;
    }
    normalized.push({
      ...item,
      amount: numericAmount,
      planId: item.planId || `plan-${numericAmount}-${idx}`,
    });
  });

  return {
    success: Boolean(response.data?.success),
    data: normalized,
    message: response.data?.message,
    source: response.data?.source,
  };
}

/**
 * Initiate a Smart Wallet recharge.
 * SAFETY: Forces wallet-only payment, forces circle='NA' and billDetails={} for
 * postpaid/DTH, and must never be auto-retried.
 */
export async function initiateRecharge(
  payload: InitiateRechargePayload,
): Promise<InitiateRechargeResponse> {
  const isNonPrepaid =
    payload.rechargeType === 'postpaid' || payload.rechargeType === 'dth';

  const body = {
    mobileNumber: payload.mobileNumber,
    operator: payload.operator,
    circle: isNonPrepaid ? 'NA' : payload.circle,
    amount: payload.amount,
    rechargeType: payload.rechargeType,
    planId: payload.planId ?? '',
    planDescription: payload.planDescription ?? '',
    paymentMethod: 'wallet' as const,
    billDetails: isNonPrepaid ? {} : payload.billDetails ?? {},
  };

  const response = await apiClient.post<InitiateRechargeResponse>(
    API_PATHS.recharge.initiate,
    body,
    { timeout: INITIATE_TIMEOUT_MS },
  );

  return response.data;
}

export async function checkRechargeStatus(
  rechargeId: string,
): Promise<RechargeStatusResponse> {
  const response = await apiClient.get<RechargeStatusResponse>(
    API_PATHS.recharge.status(rechargeId),
  );
  return response.data;
}

export async function getRechargeHistory(
  params: RechargeHistoryParams = {},
): Promise<RechargeHistoryResponse> {
  const response = await apiClient.get<RechargeHistoryResponse>(
    API_PATHS.recharge.history,
    {
      params: {
        page: params.page ?? 1,
        limit: params.limit ?? 15,
        status: params.status ?? 'all',
      },
    },
  );
  return response.data;
}

/**
 * Returns true if the error means the HTTP request may have reached the server
 * (network drop, socket reset, or timeout) — so the user MUST check history
 * before retrying to avoid double-spending.
 */
export function isAmbiguousNetworkError(error: unknown): boolean {
  if (isAxiosError(error)) {
    return !error.response;
  }
  return false;
}
