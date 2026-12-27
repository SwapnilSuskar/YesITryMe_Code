import { API_PATHS } from '../config/api';
import { formatMoney } from '../utils/format';
import {
  appendImageToFormData,
  type CompressedImage,
} from '../utils/imageUpload';
import { apiClient } from './apiClient';

export const MIN_TOPUP_INR = 300;
export const MIN_PAYOUT_INR = 200;
export const PAYOUT_ADMIN_CHARGE_RATE = 0.1;
export const PAYOUT_TDS_RATE = 0.02;
export const COINS_PER_RUPEE = 100;
export const MIN_COIN_WITHDRAWAL = 20000;
export const MAX_COIN_WITHDRAWAL = 100000;

export const TOPUP_PAYMENT_METHODS = [
  'UPI',
  'Bank Transfer',
  'Paytm',
  'PhonePe',
  'Google Pay',
] as const;

export type TopUpPaymentMethod = (typeof TOPUP_PAYMENT_METHODS)[number];
export type PayoutPaymentMethod = 'bank_transfer' | 'upi' | 'cash';
export type SmartWalletFilterType = 'all' | 'payments' | 'topups' | 'refunds';
export type FundType =
  | 'mobileFund'
  | 'laptopFund'
  | 'bikeFund'
  | 'carFund'
  | 'houseFund'
  | 'travelFund';
export type SpecialIncomeType =
  | 'leaderShipFund'
  | 'royaltyIncome'
  | 'rewardIncome';

export interface WalletBalanceResponse {
  success: boolean;
  balance: number;
  smartWalletBalance: number;
  isActiveMember: boolean;
}

export interface PayoutConditions {
  totalPayoutRequests: number;
  hasMinimumPayoutRequests: boolean;
  totalReferrals: number;
  hasMinimumReferrals: boolean;
  referralsWithCoursePurchases: number;
  hasMinimumCoursePurchases: boolean;
  isEligibleForPassiveIncome: boolean;
}

export interface PayoutEligibilityResponse {
  success: boolean;
  isEligible: boolean;
  withdrawableAmount: number;
  withdrawalType: 'none' | 'active_only' | 'passive_only' | 'both' | string;
  activeIncome: number;
  passiveIncome: number;
  conditions: PayoutConditions;
}

export interface PayoutPaymentDetails {
  accountNumber?: string;
  ifscCode?: string;
  upiId?: string;
  accountHolderName?: string;
}

export interface RequestPayoutPayload {
  amount: number;
  paymentMethod: PayoutPaymentMethod;
  paymentDetails: PayoutPaymentDetails;
}

export interface PayoutRecord {
  _id: string;
  userId?: string;
  userName?: string;
  amount: number;
  netAmount: number;
  adminCharge: number;
  tds: number;
  status: 'pending' | 'approved' | 'rejected' | 'completed' | string;
  requestDate?: string;
  processedDate?: string | null;
  adminNotes?: string;
  withdrawalType?: 'regular' | 'fund' | 'special_income' | 'active_income' | string;
  fundType?: FundType | string;
  incomeType?: SpecialIncomeType | string;
  paymentMethod?: PayoutPaymentMethod | string;
  paymentDetails?: PayoutPaymentDetails;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RequestPayoutResponse {
  success: boolean;
  message: string;
  data?: {
    payout: PayoutRecord;
    charges: {
      grossAmount: number;
      adminCharge: number;
      tds: number;
      netAmount: number;
    };
  };
}

export interface PayoutHistoryResponse {
  success: boolean;
  payouts: PayoutRecord[];
}

export interface PaginationInfo {
  currentPage: number;
  totalPages: number;
  totalItems?: number;
  totalTransactions?: number;
  itemsPerPage?: number;
  hasNextPage?: boolean;
}

export interface TDSHistoryResponse {
  success: boolean;
  data: {
    tdsHistory: PayoutRecord[];
    pagination: PaginationInfo;
    summary: {
      totalTDS: number;
      totalTransactions: number;
    };
  };
}

export interface SmartWalletTransaction {
  _id?: string;
  type:
    | 'topup'
    | 'recharge_payment'
    | 'recharge_refund'
    | 'admin_adjustment'
    | 'transfer_in'
    | 'transfer_out'
    | string;
  amount: number;
  description: string;
  status: 'pending' | 'completed' | 'failed' | 'cancelled' | string;
  reference?: string;
  rechargeId?: string;
  topUpId?: string;
  adminNotes?: string;
  counterpartyUserId?: string;
  counterpartyMobile?: string;
  counterpartyName?: string;
  note?: string;
  createdAt?: string;
}

export interface SmartWalletTransactionsResponse {
  success: boolean;
  balance: number;
  totalAdded: number;
  totalSpent: number;
  totalRefunded: number;
  transactions: SmartWalletTransaction[];
  page: number;
  totalPages: number;
  totalTransactions: number;
}

export interface WalletTransferPayload {
  recipientUserId?: string;
  recipientMobile?: string;
  amount: number;
  note?: string;
}

export interface WalletTransferRecipient {
  userId?: string;
  name?: string;
  mobile?: string;
}

export interface WalletTransferResponse {
  success: boolean;
  message: string;
  balance: number;
  reference: string;
  recipient?: WalletTransferRecipient;
}

export interface SubmitTopUpPayload {
  paymentProof: CompressedImage;
  paymentAmount: number;
  paymentMethod: TopUpPaymentMethod;
  transactionId: string;
  payerName: string;
  payerMobile: string;
  payerEmail: string;
  additionalNotes?: string;
}

export interface SubmitTopUpResponse {
  success: boolean;
  message: string;
  data?: {
    topUpId: string;
    status: string;
  };
}

export interface TopUpRecord {
  id: string;
  paymentAmount: number;
  paymentMethod: string;
  transactionId: string;
  status: 'pending' | 'approved' | 'rejected' | string;
  submittedAt?: string;
  approvedAt?: string;
  rejectedAt?: string;
  rejectionReason?: string;
}

export interface TopUpHistoryResponse {
  success: boolean;
  data: {
    topUps: TopUpRecord[];
  };
}

export interface CoinTransaction {
  _id?: string;
  type: string;
  amount: number;
  status: string;
  reference?: string;
  description?: string;
  metadata?: {
    status?: string;
    amountInRupees?: string | number;
    bonusType?: string;
    requestId?: string;
    [key: string]: unknown;
  };
  createdAt?: string;
}

export interface CoinBalanceResponse {
  success: boolean;
  data: {
    balance: number;
    totalEarned: number;
    totalWithdrawn: number;
    activeIncome: number;
    activationBonusGranted: boolean;
    transactions: CoinTransaction[];
  };
}

export interface ActivationBonusResponse {
  success: boolean;
  message: string;
  newBalance: number;
}

export interface CoinWithdrawResponse {
  success: boolean;
  message: string;
  newBalance: number;
  requestId?: string;
  estimatedProcessingTime?: string;
}

export interface CoinTransactionsResponse {
  success: boolean;
  data: {
    transactions: CoinTransaction[];
    pagination: PaginationInfo;
  };
}

export interface CommissionSummary {
  totalEarned?: number;
  activeIncome?: number;
  passiveIncome?: number;
  balance?: number;
  walletBalance?: number;
  totalWithdrawn?: number;
  totalReferrals?: number;
  directReferrals?: number;
  totalCommissions?: number;
  [key: string]: unknown;
}

export interface CommissionSummaryResponse {
  success: boolean;
  data: CommissionSummary | null;
}

export interface CommissionTransaction {
  _id?: string;
  type?: string;
  amount: number;
  description?: string;
  status?: string;
  reference?: string;
  fundType?: string;
  incomeType?: string;
  level?: number;
  fromUserName?: string;
  createdAt?: string;
}

export interface CommissionTransactionsResponse {
  success: boolean;
  data: {
    transactions: CommissionTransaction[];
    pagination: PaginationInfo;
  };
}

export interface UserFundsData {
  _id?: string;
  userId?: string;
  mobileFund: number;
  laptopFund: number;
  bikeFund: number;
  carFund: number;
  houseFund: number;
  travelFund: number;
}

export interface UserFundsResponse {
  success: boolean;
  data: UserFundsData | null;
}

export interface SpecialIncomeData {
  _id?: string;
  userId?: string;
  leaderShipFund: number;
  royaltyIncome: number;
  rewardIncome: number;
}

export interface SpecialIncomeResponse {
  success: boolean;
  data: SpecialIncomeData | null;
}

export interface KycStatusData {
  _id?: string;
  userId?: string;
  status?: 'pending' | 'approved' | 'rejected' | string;
  rejectionReason?: string;
  submittedAt?: string;
  approvedAt?: string;
  rejectedAt?: string;
}

export interface PayoutChargesPreview {
  grossAmount: number;
  adminCharge: number;
  tds: number;
  netAmount: number;
}

export const FUND_LABELS: Record<FundType, string> = {
  mobileFund: 'Mobile Fund',
  laptopFund: 'Laptop Fund',
  bikeFund: 'Bike Fund',
  carFund: 'Car Fund',
  houseFund: 'House Fund',
  travelFund: 'Travel Fund',
};

export const SPECIAL_INCOME_LABELS: Record<SpecialIncomeType, string> = {
  leaderShipFund: 'Leadership Fund',
  royaltyIncome: 'Royalty Income',
  rewardIncome: 'Reward Income',
};

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function formatInr(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return formatMoney(0, 'INR', 0);
  const rounded = roundMoney(num);
  const hasPaise = Math.abs(rounded - Math.trunc(rounded)) > 0.001;
  return formatMoney(rounded, 'INR', hasPaise ? 2 : 0);
}

export function calculatePayoutPreview(amount: number): PayoutChargesPreview {
  const gross = roundMoney(Math.max(0, amount));
  const adminCharge = roundMoney(gross * PAYOUT_ADMIN_CHARGE_RATE);
  const tds = roundMoney(gross * PAYOUT_TDS_RATE);
  const netAmount = roundMoney(Math.max(0, gross - adminCharge - tds));
  return {
    grossAmount: gross,
    adminCharge,
    tds,
    netAmount,
  };
}

export function formatDateShort(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatPaymentMethodLabel(method?: string | null): string {
  switch ((method || '').toLowerCase()) {
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'upi':
      return 'UPI';
    case 'cash':
      return 'Cash';
    default:
      return method || '—';
  }
}

export function formatWithdrawalTypeLabel(
  type?: string | null,
  fundType?: string | null,
  incomeType?: string | null,
): string {
  if (type === 'fund' && fundType) {
    return FUND_LABELS[fundType as FundType] ?? fundType;
  }
  if (type === 'special_income' && incomeType) {
    return SPECIAL_INCOME_LABELS[incomeType as SpecialIncomeType] ?? incomeType;
  }
  if (type === 'active_income') {
    return 'Active Income';
  }
  return 'Main Wallet';
}

// ---------------------------------------------------------------------------
// API calls
// ---------------------------------------------------------------------------

export async function getWalletBalance(): Promise<WalletBalanceResponse> {
  const res = await apiClient.get<WalletBalanceResponse>(API_PATHS.payout.balance);
  return {
    success: Boolean(res.data?.success),
    balance: Number(res.data?.balance ?? 0),
    smartWalletBalance: Number(res.data?.smartWalletBalance ?? 0),
    isActiveMember: Boolean(res.data?.isActiveMember),
  };
}

export async function getPayoutEligibility(): Promise<PayoutEligibilityResponse> {
  const res = await apiClient.get<PayoutEligibilityResponse>(
    API_PATHS.payout.eligibility,
  );
  return {
    success: Boolean(res.data?.success),
    isEligible: Boolean(res.data?.isEligible),
    withdrawableAmount: Number(res.data?.withdrawableAmount ?? 0),
    withdrawalType: res.data?.withdrawalType ?? 'none',
    activeIncome: Number(res.data?.activeIncome ?? 0),
    passiveIncome: Number(res.data?.passiveIncome ?? 0),
    conditions: res.data?.conditions ?? {
      totalPayoutRequests: 0,
      hasMinimumPayoutRequests: true,
      totalReferrals: 0,
      hasMinimumReferrals: false,
      referralsWithCoursePurchases: 0,
      hasMinimumCoursePurchases: false,
      isEligibleForPassiveIncome: false,
    },
  };
}

export async function requestPayout(
  payload: RequestPayoutPayload,
): Promise<RequestPayoutResponse> {
  const res = await apiClient.post<RequestPayoutResponse>(
    API_PATHS.payout.request,
    payload,
  );
  return res.data;
}

export async function getPayoutHistory(limit = 50): Promise<PayoutHistoryResponse> {
  const res = await apiClient.get<PayoutHistoryResponse>(API_PATHS.payout.history, {
    params: { limit },
  });
  return {
    success: Boolean(res.data?.success),
    payouts: Array.isArray(res.data?.payouts) ? res.data.payouts : [],
  };
}

export async function getTDSHistory(
  page = 1,
  limit = 50,
): Promise<TDSHistoryResponse> {
  const res = await apiClient.get<TDSHistoryResponse>(API_PATHS.payout.tdsHistory, {
    params: { page, limit },
  });
  return res.data;
}

export async function getSmartWalletTransactions(params: {
  page?: number;
  limit?: number;
  type?: SmartWalletFilterType;
} = {}): Promise<SmartWalletTransactionsResponse> {
  const { page = 1, limit = 20, type = 'all' } = params;
  const res = await apiClient.get<SmartWalletTransactionsResponse>(
    API_PATHS.recharge.walletTransactions,
    { params: { page, limit, type } },
  );
  return {
    success: Boolean(res.data?.success),
    balance: Number(res.data?.balance ?? 0),
    totalAdded: Number(res.data?.totalAdded ?? 0),
    totalSpent: Number(res.data?.totalSpent ?? 0),
    totalRefunded: Number(res.data?.totalRefunded ?? 0),
    transactions: Array.isArray(res.data?.transactions)
      ? res.data.transactions
      : [],
    page: Number(res.data?.page ?? page),
    totalPages: Number(res.data?.totalPages ?? 1),
    totalTransactions: Number(res.data?.totalTransactions ?? 0),
  };
}

export async function transferSmartWallet(
  payload: WalletTransferPayload,
): Promise<WalletTransferResponse> {
  const res = await apiClient.post<WalletTransferResponse>(
    API_PATHS.recharge.walletTransfer,
    payload,
  );
  return res.data;
}

export async function submitWalletTopUp(
  payload: SubmitTopUpPayload,
): Promise<SubmitTopUpResponse> {
  const formData = new FormData();
  await appendImageToFormData(formData, 'paymentProof', payload.paymentProof);
  formData.append('paymentAmount', String(roundMoney(payload.paymentAmount)));
  formData.append('paymentMethod', payload.paymentMethod);
  formData.append('transactionId', payload.transactionId.trim());
  formData.append('payerName', payload.payerName.trim());
  formData.append('payerMobile', payload.payerMobile.trim());
  formData.append('payerEmail', payload.payerEmail.trim());
  if (payload.additionalNotes?.trim()) {
    formData.append('additionalNotes', payload.additionalNotes.trim());
  }

  const res = await apiClient.post<SubmitTopUpResponse>(
    API_PATHS.walletTopUp.submit,
    formData,
    { timeout: 30000 },
  );
  return res.data;
}

export async function getWalletTopUpHistory(): Promise<TopUpHistoryResponse> {
  const res = await apiClient.get<TopUpHistoryResponse>(
    API_PATHS.walletTopUp.history,
  );
  return {
    success: Boolean(res.data?.success),
    data: {
      topUps: Array.isArray(res.data?.data?.topUps) ? res.data.data.topUps : [],
    },
  };
}

export async function getCoinBalance(): Promise<CoinBalanceResponse> {
  const res = await apiClient.get<CoinBalanceResponse>(API_PATHS.coins.balance);
  return res.data;
}

export async function claimCoinActivationBonus(): Promise<ActivationBonusResponse> {
  const res = await apiClient.post<ActivationBonusResponse>(
    API_PATHS.coins.activationBonus,
  );
  return res.data;
}

export async function withdrawCoins(
  amountCoins: number,
): Promise<CoinWithdrawResponse> {
  const res = await apiClient.post<CoinWithdrawResponse>(
    API_PATHS.coins.withdraw,
    { amount: Math.trunc(amountCoins) },
  );
  return res.data;
}

export async function getCoinTransactions(params: {
  page?: number;
  limit?: number;
  type?: string;
  status?: string;
} = {}): Promise<CoinTransactionsResponse> {
  const { page = 1, limit = 50, type = '', status = '' } = params;
  const res = await apiClient.get<CoinTransactionsResponse>(
    API_PATHS.coins.transactions,
    {
      params: {
        page,
        limit,
        ...(type ? { type } : {}),
        ...(status ? { status } : {}),
      },
    },
  );
  return res.data;
}

export async function getCommissionSummary(): Promise<CommissionSummaryResponse> {
  const res = await apiClient.get<CommissionSummaryResponse>(
    API_PATHS.packages.commissionSummary,
  );
  return res.data;
}

export async function getCommissionTransactions(params: {
  page?: number;
  limit?: number;
} = {}): Promise<CommissionTransactionsResponse> {
  const { page = 1, limit = 20 } = params;
  const res = await apiClient.get<CommissionTransactionsResponse>(
    API_PATHS.packages.commissionTransactions,
    { params: { page, limit } },
  );
  return res.data;
}

export async function getUserFunds(userId: string): Promise<UserFundsResponse> {
  const res = await apiClient.get<UserFundsResponse>(API_PATHS.funds.user(userId));
  return res.data;
}

export async function withdrawFund(payload: {
  fundType: FundType;
  amount: number;
  adminNotes?: string;
}): Promise<{ success: boolean; message: string; data?: UserFundsData }> {
  const res = await apiClient.post<{
    success: boolean;
    message: string;
    data?: UserFundsData;
  }>(API_PATHS.funds.withdraw, payload);
  return res.data;
}

export async function getSpecialIncome(
  userId: string,
): Promise<SpecialIncomeResponse> {
  const res = await apiClient.get<SpecialIncomeResponse>(
    API_PATHS.specialIncome.user(userId),
  );
  return res.data;
}

export async function withdrawSpecialIncome(payload: {
  incomeType: SpecialIncomeType;
  amount: number;
  adminNotes?: string;
}): Promise<{ success: boolean; message: string; data?: SpecialIncomeData }> {
  const res = await apiClient.post<{
    success: boolean;
    message: string;
    data?: SpecialIncomeData;
  }>(API_PATHS.specialIncome.withdraw, payload);
  return res.data;
}

export async function getKycStatus(): Promise<KycStatusData | null> {
  try {
    const res = await apiClient.get<{ success?: boolean; data?: KycStatusData }>(
      API_PATHS.kyc.status,
    );
    return res.data?.data ?? null;
  } catch (err: unknown) {
    const status =
      err && typeof err === 'object' && 'response' in err
        ? (err as { response?: { status?: number } }).response?.status
        : undefined;
    if (status === 404) {
      return null;
    }
    throw err;
  }
}
