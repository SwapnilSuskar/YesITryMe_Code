import type { TextStyle, ViewStyle } from 'react-native';

export const colors = {
  brand: {
    solid: '#CC3E00',
    solidPressed: '#B33700',
    accent: '#FF4E00',
    softBg: '#FFF5F0',
    softBorder: '#FDBA94',
    softText: '#9A2E00',
  },
  slate: {
    50: '#F8FAFC',
    100: '#F1F5F9',
    200: '#E2E8F0',
    300: '#CBD5E1',
    400: '#94A3B8',
    500: '#64748B',
    600: '#475569',
    700: '#334155',
    800: '#1E293B',
    900: '#0F172A',
  },
  white: '#FFFFFF',
  black: '#000000',
  transparent: 'transparent',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceInset: '#F1F5F9',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  text: {
    primary: '#0F172A',
    secondary: '#475569',
    muted: '#64748B',
    subtle: '#94A3B8',
    inverse: '#FFFFFF',
    brand: '#CC3E00',
  },
  success: {
    bg: '#ECFDF5',
    border: '#A7F3D0',
    text: '#047857',
    solid: '#059669',
  },
  pending: {
    bg: '#FFFBEB',
    border: '#FDE68A',
    text: '#B45309',
    solid: '#D97706',
  },
  warning: {
    bg: '#FFFBEB',
    border: '#FCD34D',
    text: '#92400E',
    solid: '#D97706',
  },
  danger: {
    bg: '#FEF2F2',
    border: '#FECACA',
    text: '#B91C1C',
    solid: '#DC2626',
    solidPressed: '#B91C1C',
  },
  info: {
    bg: '#EFF6FF',
    border: '#BFDBFE',
    text: '#1D4ED8',
    solid: '#2563EB',
  },
  neutral: {
    bg: '#F1F5F9',
    border: '#E2E8F0',
    text: '#475569',
    solid: '#64748B',
  },
} as const;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const radius = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
} as const;

export const touchTarget = 48;

export const shadows: Record<'none' | 'card' | 'subtle' | 'floating', ViewStyle> = {
  none: {
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  subtle: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  card: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  floating: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 6,
  },
};

export const typography = {
  display: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.text.primary,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
    color: colors.text.primary,
  },
  heading: {
    fontFamily: fonts.semiBold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.text.primary,
  },
  subheading: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text.primary,
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text.primary,
  },
  bodyMedium: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text.primary,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text.secondary,
  },
  caption: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text.muted,
  },
  button: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  buttonSm: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    lineHeight: 18,
  },
  badge: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 16,
  },
} as const satisfies Record<string, TextStyle>;

export type StatusTone =
  | 'success'
  | 'warning'
  | 'pending'
  | 'danger'
  | 'info'
  | 'neutral'
  | 'accent';

export interface ToneStyle {
  bg: string;
  border: string;
  text: string;
}

export const toneStyles: Record<StatusTone, ToneStyle> = {
  success: {
    bg: colors.success.bg,
    border: colors.success.border,
    text: colors.success.text,
  },
  warning: {
    bg: colors.warning.bg,
    border: colors.warning.border,
    text: colors.warning.text,
  },
  pending: {
    bg: colors.pending.bg,
    border: colors.pending.border,
    text: colors.pending.text,
  },
  danger: {
    bg: colors.danger.bg,
    border: colors.danger.border,
    text: colors.danger.text,
  },
  info: {
    bg: colors.info.bg,
    border: colors.info.border,
    text: colors.info.text,
  },
  neutral: {
    bg: colors.neutral.bg,
    border: colors.neutral.border,
    text: colors.neutral.text,
  },
  accent: {
    bg: colors.brand.softBg,
    border: colors.brand.softBorder,
    text: colors.brand.softText,
  },
};

const STATUS_TONE_MAP: Record<string, Exclude<StatusTone, 'accent'>> = {
  active: 'success',
  approved: 'success',
  completed: 'success',
  verified: 'success',
  kyc_verified: 'success',
  published: 'success',
  paid: 'success',
  delivered: 'success',
  success: 'success',
  pending: 'pending',
  processing: 'pending',
  submitted: 'pending',
  draft: 'warning',
  on_hold: 'warning',
  unverified: 'warning',
  rejected: 'danger',
  failed: 'danger',
  cancelled: 'danger',
  canceled: 'danger',
  blocked: 'danger',
  suspended: 'danger',
  expired: 'danger',
  refunded: 'info',
  free: 'info',
  shipped: 'info',
};

export function statusTone(value?: string | null): Exclude<StatusTone, 'accent'> {
  if (!value) {
    return 'neutral';
  }
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return STATUS_TONE_MAP[normalized] ?? 'neutral';
}
