const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

function toFiniteNumber(value: number | string): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const cleaned = value.replace(/,/g, '').trim();
  if (!cleaned) {
    return null;
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatAmount(value: number | string, decimals = 0): string {
  const num = toFiniteNumber(value);
  if (num === null) {
    return '0';
  }
  const safeDecimals = Number.isFinite(decimals)
    ? Math.max(0, Math.min(20, Math.trunc(decimals)))
    : 0;
  const normalized = num === 0 ? 0 : num;

  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: safeDecimals,
    maximumFractionDigits: safeDecimals,
  }).format(normalized);
}

export function formatMoney(
  value: number | string,
  currency = 'INR',
  decimals = 0,
): string {
  const num = toFiniteNumber(value);
  const safeNum = num === null || num === 0 ? 0 : num;
  const code = currency.trim().toUpperCase() || 'INR';
  const symbol = CURRENCY_SYMBOLS[code];
  const formattedAbs = formatAmount(Math.abs(safeNum), decimals);
  const sign = safeNum < 0 ? '-' : '';

  if (symbol) {
    return `${sign}${symbol}${formattedAbs}`;
  }
  return `${sign}${code} ${formattedAbs}`;
}

export function normalizeMobile(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length > 10) {
    return digits.slice(-10);
  }
  return digits;
}

export function isValidIndianMobile(mobile: string): boolean {
  return /^\d{10}$/.test(mobile);
}

export function maskMobile(mobile?: string | null): string {
  if (!mobile) {
    return '';
  }
  const digits = normalizeMobile(mobile);
  if (!digits) {
    return '';
  }
  if (digits.length <= 4) {
    return '••••';
  }
  const visible = digits.slice(-4);
  const masked = '•'.repeat(digits.length - 4);
  return `${masked}${visible}`;
}
