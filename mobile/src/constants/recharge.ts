import type { StatusTone } from '@/theme/tokens';

export type RechargeType = 'prepaid' | 'postpaid' | 'dth';

export type RechargeStatus =
  | 'pending'
  | 'payment_success'
  | 'processing'
  | 'success'
  | 'failed'
  | 'refunded'
  | 'cancelled';

export const MINIMUM_RECHARGE_AMOUNT = 10;
export const MOBILE_REGEX = /^[6-9]\d{9}$/;
export const DTH_SUBSCRIBER_REGEX = /^\d{10,12}$/;

export const STATUS_POLL_INTERVAL_MS = 4000;
export const STATUS_POLL_MAX_DURATION_MS = 60_000;

export const OPEN_RECHARGE_STATUSES: readonly RechargeStatus[] = [
  'pending',
  'payment_success',
  'processing',
];

export const TERMINAL_RECHARGE_STATUSES: readonly RechargeStatus[] = [
  'success',
  'failed',
  'refunded',
  'cancelled',
];

export function isOpenRechargeStatus(status?: string | null): boolean {
  if (!status) return false;
  return (OPEN_RECHARGE_STATUSES as readonly string[]).includes(
    status.toLowerCase(),
  );
}

export function isTerminalRechargeStatus(status?: string | null): boolean {
  if (!status) return false;
  return (TERMINAL_RECHARGE_STATUSES as readonly string[]).includes(
    status.toLowerCase(),
  );
}

export interface OperatorOption {
  /** Exact server-expected operator string (do NOT alter casing!) */
  value: string;
  /** Friendly short label shown inside chip UI */
  label: string;
  /** Short 1-2 char monogram for crisp avatar badges */
  shortCode: string;
  /** Active-member upfront discount percentage */
  discountRate: number;
  /** Brand accent color for chip badge */
  accentColor: string;
  /** Soft tint background for chip badge */
  softBg: string;
  /** Soft border color for selected/tinted states */
  softBorder: string;
  /** Type grouping */
  type: RechargeType;
}

export const PREPAID_OPERATORS: readonly OperatorOption[] = [
  {
    value: 'Airtel',
    label: 'Airtel',
    shortCode: 'Ai',
    discountRate: 0.5,
    accentColor: '#DC2626',
    softBg: '#FEF2F2',
    softBorder: '#FECACA',
    type: 'prepaid',
  },
  {
    value: 'RELIANCE JIO',
    label: 'Jio',
    shortCode: 'Jio',
    discountRate: 0,
    accentColor: '#1D4ED8',
    softBg: '#EFF6FF',
    softBorder: '#BFDBFE',
    type: 'prepaid',
  },
  {
    value: 'Vodafone',
    label: 'Vodafone',
    shortCode: 'Vi',
    discountRate: 1,
    accentColor: '#E11D48',
    softBg: '#FFF1F2',
    softBorder: '#FECDD3',
    type: 'prepaid',
  },
  {
    value: 'Idea',
    label: 'Idea',
    shortCode: 'Id',
    discountRate: 1,
    accentColor: '#D97706',
    softBg: '#FFFBEB',
    softBorder: '#FDE68A',
    type: 'prepaid',
  },
  {
    value: 'BSNL TOPUP',
    label: 'BSNL Topup',
    shortCode: 'BT',
    discountRate: 1,
    accentColor: '#0369A1',
    softBg: '#F0F9FF',
    softBorder: '#BAE6FD',
    type: 'prepaid',
  },
  {
    value: 'BSNL STV',
    label: 'BSNL STV',
    shortCode: 'BS',
    discountRate: 1,
    accentColor: '#0F766E',
    softBg: '#F0FDFA',
    softBorder: '#99F6E4',
    type: 'prepaid',
  },
];

export const POSTPAID_OPERATORS: readonly OperatorOption[] = [
  {
    value: 'Airtel Postpaid',
    label: 'Airtel Postpaid',
    shortCode: 'Ai',
    discountRate: 0.5,
    accentColor: '#DC2626',
    softBg: '#FEF2F2',
    softBorder: '#FECACA',
    type: 'postpaid',
  },
  {
    value: 'JIO PostPaid',
    label: 'Jio Postpaid',
    shortCode: 'Jio',
    discountRate: 0,
    accentColor: '#1D4ED8',
    softBg: '#EFF6FF',
    softBorder: '#BFDBFE',
    type: 'postpaid',
  },
  {
    value: 'Vodafone Postpaid',
    label: 'Vodafone Postpaid',
    shortCode: 'Vi',
    discountRate: 1,
    accentColor: '#E11D48',
    softBg: '#FFF1F2',
    softBorder: '#FECDD3',
    type: 'postpaid',
  },
  {
    value: 'Idea Postpaid',
    label: 'Idea Postpaid',
    shortCode: 'Id',
    discountRate: 1,
    accentColor: '#D97706',
    softBg: '#FFFBEB',
    softBorder: '#FDE68A',
    type: 'postpaid',
  },
  {
    value: 'BSNL Postpaid',
    label: 'BSNL Postpaid',
    shortCode: 'BP',
    discountRate: 1,
    accentColor: '#0369A1',
    softBg: '#F0F9FF',
    softBorder: '#BAE6FD',
    type: 'postpaid',
  },
];

export const DTH_OPERATORS: readonly OperatorOption[] = [
  {
    value: 'Tata Play',
    label: 'Tata Play',
    shortCode: 'TP',
    discountRate: 2,
    accentColor: '#7C3AED',
    softBg: '#F5F3FF',
    softBorder: '#DDD6FE',
    type: 'dth',
  },
  {
    value: 'Airtel Digital TV',
    label: 'Airtel DTH',
    shortCode: 'Ai',
    discountRate: 2,
    accentColor: '#DC2626',
    softBg: '#FEF2F2',
    softBorder: '#FECACA',
    type: 'dth',
  },
  {
    value: 'Dish TV',
    label: 'Dish TV',
    shortCode: 'DT',
    discountRate: 2,
    accentColor: '#EA580C',
    softBg: '#FFF7ED',
    softBorder: '#FED7AA',
    type: 'dth',
  },
  {
    value: 'Videocon d2h',
    label: 'Videocon d2h',
    shortCode: 'd2h',
    discountRate: 2,
    accentColor: '#4F46E5',
    softBg: '#EEF2FF',
    softBorder: '#C7D2FE',
    type: 'dth',
  },
  {
    value: 'Sun Direct',
    label: 'Sun Direct',
    shortCode: 'SD',
    discountRate: 2,
    accentColor: '#CA8A04',
    softBg: '#FEFCE8',
    softBorder: '#FEF08A',
    type: 'dth',
  },
];

export const ALL_OPERATORS: readonly OperatorOption[] = [
  ...PREPAID_OPERATORS,
  ...POSTPAID_OPERATORS,
  ...DTH_OPERATORS,
];

export function getOperatorsByType(type: RechargeType): readonly OperatorOption[] {
  switch (type) {
    case 'postpaid':
      return POSTPAID_OPERATORS;
    case 'dth':
      return DTH_OPERATORS;
    case 'prepaid':
    default:
      return PREPAID_OPERATORS;
  }
}

export function findOperatorOption(
  operatorValue?: string | null,
): OperatorOption | undefined {
  if (!operatorValue) return undefined;
  return ALL_OPERATORS.find((op) => op.value === operatorValue);
}

export interface CircleOption {
  label: string;
  textCode: string;
  numericCode: string;
  aliases: readonly string[];
}

// All 26 circles matching server CIRCLE_NUMERIC_CODE_MAP & client MobileRecharge.jsx
export const CIRCLE_OPTIONS: readonly CircleOption[] = [
  { label: 'Andhra Pradesh', textCode: 'AP', numericCode: '13', aliases: ['AP', '13'] },
  { label: 'Assam', textCode: 'AS', numericCode: '24', aliases: ['AS', '24'] },
  {
    label: 'Bihar & Jharkhand',
    textCode: 'BH',
    numericCode: '17',
    aliases: ['Bihar', 'Jharkhand', 'BH', '17'],
  },
  { label: 'Chennai', textCode: 'CH', numericCode: '7', aliases: ['CH', '7'] },
  {
    label: 'Delhi NCR',
    textCode: 'DL',
    numericCode: '5',
    aliases: ['Delhi', 'NCR', 'DL', '5'],
  },
  { label: 'Goa', textCode: 'GA', numericCode: '15', aliases: ['GA', '15'] },
  { label: 'Gujarat', textCode: 'GJ', numericCode: '12', aliases: ['GJ', '12'] },
  { label: 'Haryana', textCode: 'HR', numericCode: '20', aliases: ['HR', '20'] },
  {
    label: 'Himachal Pradesh',
    textCode: 'HP',
    numericCode: '21',
    aliases: ['HP', '21'],
  },
  {
    label: 'Jammu & Kashmir',
    textCode: 'JK',
    numericCode: '25',
    aliases: ['Jammu', 'Kashmir', 'JK', '25'],
  },
  { label: 'Karnataka', textCode: 'KA', numericCode: '9', aliases: ['KA', '9'] },
  { label: 'Kerala', textCode: 'KL', numericCode: '14', aliases: ['KL', '14'] },
  { label: 'Kolkata', textCode: 'KO', numericCode: '6', aliases: ['KO', '6'] },
  {
    label: 'Madhya Pradesh & Chhattisgarh',
    textCode: 'MP',
    numericCode: '16',
    aliases: ['Madhya Pradesh', 'Chhattisgarh', 'MP', '16'],
  },
  {
    label: 'Maharashtra',
    textCode: 'MH',
    numericCode: '4',
    aliases: ['MH', '4'],
  },
  { label: 'Mumbai', textCode: 'MB', numericCode: '3', aliases: ['MB', '3'] },
  {
    label: 'North East',
    textCode: 'NE',
    numericCode: '26',
    aliases: ['NE', '26'],
  },
  {
    label: 'Odisha',
    textCode: 'OR',
    numericCode: '23',
    aliases: ['Orissa', 'OR', '23'],
  },
  { label: 'Punjab', textCode: 'PB', numericCode: '1', aliases: ['PB', '1'] },
  { label: 'Rajasthan', textCode: 'RJ', numericCode: '18', aliases: ['RJ', '18'] },
  {
    label: 'Tamil Nadu',
    textCode: 'TN',
    numericCode: '8',
    aliases: ['TN', '8'],
  },
  { label: 'Telangana', textCode: 'TS', numericCode: '28', aliases: ['TS', '28'] },
  {
    label: 'Uttar Pradesh East',
    textCode: 'UPE',
    numericCode: '10',
    aliases: ['UP East', 'UPE', '10'],
  },
  {
    label: 'Uttar Pradesh West',
    textCode: 'UPW',
    numericCode: '11',
    aliases: ['UP West', 'UPW', '11'],
  },
  {
    label: 'Uttarakhand',
    textCode: 'UK',
    numericCode: '19',
    aliases: ['UK', '19'],
  },
  {
    label: 'West Bengal',
    textCode: 'WB',
    numericCode: '2',
    aliases: ['WB', '2'],
  },
];

export function normalizeCircleToken(input?: string | number | null): string {
  if (input === undefined || input === null) return '';
  return input
    .toString()
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

const CIRCLE_LOOKUP: ReadonlyMap<string, CircleOption> = (() => {
  const map = new Map<string, CircleOption>();
  for (const option of CIRCLE_OPTIONS) {
    const tokens = [
      option.label,
      option.textCode,
      option.numericCode,
      ...option.aliases,
    ];
    for (const token of tokens) {
      const key = normalizeCircleToken(token);
      if (key && !map.has(key)) {
        map.set(key, option);
      }
    }
  }
  return map;
})();

export function findCircleOption(
  input?: string | number | null,
): CircleOption | undefined {
  const key = normalizeCircleToken(input);
  if (!key) return undefined;
  return CIRCLE_LOOKUP.get(key);
}

export function getCircleLabel(input?: string | number | null): string {
  if (input === undefined || input === null) return '';
  const raw = input.toString().trim();
  if (!raw || raw.toUpperCase() === 'NA') return '';
  const match = findCircleOption(raw);
  return match ? match.label : raw;
}

export const QUICK_AMOUNTS_BY_TYPE: Record<RechargeType, readonly number[]> = {
  prepaid: [199, 239, 299, 349, 666, 849],
  postpaid: [299, 399, 499, 699, 999],
  dth: [150, 250, 350, 500, 1000],
};

export interface DiscountBreakdown {
  originalAmount: number;
  discountRate: number;
  discountAmount: number;
  netAmount: number;
  isApplied: boolean;
}

export function calculateRechargeDiscount(
  operatorValue: string | null | undefined,
  rawAmount: number,
  isActiveMember: boolean,
): DiscountBreakdown {
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
    return {
      originalAmount: 0,
      discountRate: 0,
      discountAmount: 0,
      netAmount: 0,
      isApplied: false,
    };
  }

  const originalAmount = Math.round(rawAmount * 100) / 100;
  const operator = findOperatorOption(operatorValue);
  const eligibleRate = operator?.discountRate ?? 0;

  if (!isActiveMember || eligibleRate <= 0) {
    return {
      originalAmount,
      discountRate: 0,
      discountAmount: 0,
      netAmount: originalAmount,
      isApplied: false,
    };
  }

  const calculatedDiscount =
    Math.round(((originalAmount * eligibleRate) / 100) * 100) / 100;
  const discountAmount = Math.min(calculatedDiscount, originalAmount);
  const netAmount = Math.max(
    Math.round((originalAmount - discountAmount) * 100) / 100,
    0,
  );

  return {
    originalAmount,
    discountRate: discountAmount > 0 ? eligibleRate : 0,
    discountAmount,
    netAmount,
    isApplied: discountAmount > 0,
  };
}

export interface RechargeStatusMeta {
  label: string;
  headline: string;
  description: string;
  tone: StatusTone;
  isOpen: boolean;
  isTerminal: boolean;
}

export function getRechargeStatusMeta(
  status?: string | null,
): RechargeStatusMeta {
  switch ((status ?? '').toLowerCase()) {
    case 'success':
      return {
        label: 'Success',
        headline: 'Recharge Successful!',
        description: 'Your recharge has been completed and confirmed by the operator.',
        tone: 'success',
        isOpen: false,
        isTerminal: true,
      };
    case 'processing':
      return {
        label: 'Processing',
        headline: 'Processing Recharge…',
        description: 'Waiting for confirmation from your operator. This usually takes a few seconds.',
        tone: 'pending',
        isOpen: true,
        isTerminal: false,
      };
    case 'payment_success':
      return {
        label: 'Payment Done',
        headline: 'Submitting to Operator…',
        description: 'Smart Wallet debit succeeded. Sending your recharge request now.',
        tone: 'info',
        isOpen: true,
        isTerminal: false,
      };
    case 'pending':
      return {
        label: 'Pending',
        headline: 'Recharge Pending',
        description: 'Your recharge request is queued and waiting for an update.',
        tone: 'pending',
        isOpen: true,
        isTerminal: false,
      };
    case 'refunded':
      return {
        label: 'Refunded',
        headline: 'Amount Refunded',
        description: 'This recharge could not be completed. The amount has been refunded to your Smart Wallet.',
        tone: 'info',
        isOpen: false,
        isTerminal: true,
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        headline: 'Recharge Cancelled',
        description: 'This recharge transaction was cancelled.',
        tone: 'danger',
        isOpen: false,
        isTerminal: true,
      };
    case 'failed':
      return {
        label: 'Failed',
        headline: 'Recharge Failed',
        description: 'The operator could not complete this recharge.',
        tone: 'danger',
        isOpen: false,
        isTerminal: true,
      };
    default:
      return {
        label: status ? status.replace(/_/g, ' ') : 'Unknown',
        headline: 'Checking Status…',
        description: 'Fetching the latest status of your recharge.',
        tone: 'neutral',
        isOpen: true,
        isTerminal: false,
      };
  }
}

export function getRechargeTypeLabel(type?: string | null): string {
  switch ((type ?? '').toLowerCase()) {
    case 'postpaid':
      return 'Postpaid';
    case 'dth':
      return 'DTH';
    case 'prepaid':
    default:
      return 'Prepaid';
  }
}

export interface HistoryStatusFilterOption {
  value: 'all' | RechargeStatus;
  label: string;
}

export const HISTORY_STATUS_FILTERS: readonly HistoryStatusFilterOption[] = [
  { value: 'all', label: 'All' },
  { value: 'success', label: 'Success' },
  { value: 'processing', label: 'Processing' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'cancelled', label: 'Cancelled' },
];
