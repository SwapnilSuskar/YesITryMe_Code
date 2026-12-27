import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, type Href } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  History,
  IndianRupee,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Tv,
  Wallet,
  X,
  Zap,
} from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  Input,
  Screen,
  SegmentedTabs,
  SkeletonBlock,
  type SegmentedTabOption,
} from '@/components/ui';
import {
  CIRCLE_OPTIONS,
  DTH_SUBSCRIBER_REGEX,
  MINIMUM_RECHARGE_AMOUNT,
  MOBILE_REGEX,
  QUICK_AMOUNTS_BY_TYPE,
  calculateRechargeDiscount,
  findCircleOption,
  findOperatorOption,
  getCircleLabel,
  getOperatorsByType,
  getRechargeStatusMeta,
  getRechargeTypeLabel,
  type CircleOption,
  type OperatorOption,
  type RechargeType,
} from '@/constants/recharge';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  fetchKycStatus,
  fetchRechargePlans,
  fetchWalletBalance,
  getRechargeHistory,
  initiateRecharge,
  isAmbiguousNetworkError,
  type InitiateRechargePayload,
  type RechargePlan,
  type RechargeRecord,
} from '@/services/rechargeApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  typography,
} from '@/theme/tokens';
import { formatMoney } from '@/utils/format';
import {
  notifyError,
  notifySuccess,
  notifyWarning,
  tapLight,
  tapMedium,
} from '@/utils/haptics';

const RECHARGE_TYPE_TABS: readonly SegmentedTabOption<RechargeType>[] = [
  { value: 'prepaid', label: 'Prepaid' },
  { value: 'postpaid', label: 'Postpaid' },
  { value: 'dth', label: 'DTH' },
];

const WALLET_TOPUP_ROUTE = '/wallet/topup' as Href;
const ACCOUNT_KYC_ROUTE = '/account/kyc' as Href;
const RECHARGE_HISTORY_ROUTE = '/recharge/history' as Href;

function sanitizeAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length <= 1) {
    return parts[0].slice(0, 6);
  }
  return `${parts[0].slice(0, 6)}.${parts[1].slice(0, 2)}`;
}

function formatHistoryDate(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getDecimalPlaces(value: number): number {
  return Math.abs(value % 1) > 0.001 ? 2 : 0;
}

export default function RechargeScreen(): React.ReactElement {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const amountInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(
    null,
  );
  const inFlightRef = useRef(false);

  const [rechargeType, setRechargeType] = useState<RechargeType>('prepaid');
  const [identifier, setIdentifier] = useState('');
  const [identifierTouched, setIdentifierTouched] = useState(false);
  const [operatorValue, setOperatorValue] = useState('');
  const [selectedCircle, setSelectedCircle] = useState<CircleOption | null>(null);
  const [amountText, setAmountText] = useState('');
  const [amountTouched, setAmountTouched] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<RechargePlan | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Sheets
  const [circleSheetVisible, setCircleSheetVisible] = useState(false);
  const [circleSearch, setCircleSearch] = useState('');
  const [plansSheetVisible, setPlansSheetVisible] = useState(false);
  const [confirmSheetVisible, setConfirmSheetVisible] = useState(false);

  // Confirmation outcome banners
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirmNetworkWarning, setConfirmNetworkWarning] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [isRefreshing, setIsRefreshing] = useState(false);

  const balanceQuery = useQuery({
    queryKey: queryKeys.wallet.balance,
    queryFn: fetchWalletBalance,
    enabled: isAuthenticated,
    staleTime: 15_000,
  });

  const kycQuery = useQuery({
    queryKey: queryKeys.kyc.status,
    queryFn: fetchKycStatus,
    enabled: isAuthenticated,
    staleTime: 60_000,
  });

  const recentQuery = useQuery({
    queryKey: queryKeys.recharge.history({ page: 1, limit: 3, status: 'all' }),
    queryFn: () => getRechargeHistory({ page: 1, limit: 3, status: 'all' }),
    enabled: isAuthenticated,
    staleTime: 20_000,
  });

  const plansParams = useMemo(() => {
    if (
      rechargeType !== 'prepaid' ||
      !MOBILE_REGEX.test(identifier) ||
      !operatorValue ||
      !selectedCircle
    ) {
      return null;
    }
    return {
      mobileNumber: identifier,
      operator: operatorValue,
      circle: selectedCircle.numericCode,
      circleLabel: selectedCircle.label,
      circleCode: selectedCircle.textCode,
      circleNumeric: selectedCircle.numericCode,
    };
  }, [rechargeType, identifier, operatorValue, selectedCircle]);

  const plansQuery = useQuery({
    queryKey: queryKeys.recharge.plans(
      plansParams ? { ...plansParams } : { disabled: true },
    ),
    queryFn: () => {
      if (!plansParams) {
        return Promise.resolve({ success: true, data: [] });
      }
      return fetchRechargePlans(plansParams);
    },
    enabled: isAuthenticated && plansSheetVisible && Boolean(plansParams),
    staleTime: 60_000,
    retry: 1,
  });

  // Never auto-retry recharge initiation — double-spend protection
  const initiateMutation = useMutation({
    mutationFn: (payload: InitiateRechargePayload) => initiateRecharge(payload),
    retry: 0,
  });

  const isDth = rechargeType === 'dth';
  const isPrepaid = rechargeType === 'prepaid';
  const isPostpaid = rechargeType === 'postpaid';

  const operators = useMemo(
    () => getOperatorsByType(rechargeType),
    [rechargeType],
  );

  const selectedOperator: OperatorOption | undefined = useMemo(
    () => findOperatorOption(operatorValue),
    [operatorValue],
  );

  const smartWalletBalance = balanceQuery.data?.smartWalletBalance ?? null;
  const isActiveMember =
    typeof balanceQuery.data?.isActiveMember === 'boolean'
      ? balanceQuery.data.isActiveMember
      : user?.status === 'active';

  const kycApproved =
    kycQuery.data?.status === 'approved' || Boolean(user?.kycApprovedDate);
  const showKycBanner = !kycQuery.isLoading && !kycApproved;

  const isIdentifierValid = useMemo(() => {
    if (isDth) {
      return DTH_SUBSCRIBER_REGEX.test(identifier);
    }
    return MOBILE_REGEX.test(identifier);
  }, [isDth, identifier]);

  const numericAmount = useMemo(() => {
    const parsed = parseFloat(amountText);
    return Number.isFinite(parsed) ? parsed : 0;
  }, [amountText]);

  const isAmountValid = numericAmount >= MINIMUM_RECHARGE_AMOUNT;

  const discount = useMemo(
    () => calculateRechargeDiscount(operatorValue, numericAmount, isActiveMember),
    [operatorValue, numericAmount, isActiveMember],
  );

  const isInsufficientBalance =
    smartWalletBalance !== null &&
    discount.netAmount > 0 &&
    discount.netAmount > smartWalletBalance;

  const remainingBalance =
    smartWalletBalance !== null
      ? Math.max(
          Math.round((smartWalletBalance - discount.netAmount) * 100) / 100,
          0,
        )
      : null;

  const filteredCircles = useMemo(() => {
    const q = circleSearch.trim().toLowerCase();
    if (!q) return CIRCLE_OPTIONS;
    return CIRCLE_OPTIONS.filter(
      (circle) =>
        circle.label.toLowerCase().includes(q) ||
        circle.textCode.toLowerCase().includes(q) ||
        circle.numericCode === q ||
        circle.aliases.some((alias) => alias.toLowerCase().includes(q)),
    );
  }, [circleSearch]);

  const quickAmounts = QUICK_AMOUNTS_BY_TYPE[rechargeType];
  const recentRecharges: RechargeRecord[] =
    recentQuery.data?.data?.recharges ?? [];

  const canBrowsePlans =
    isPrepaid && isIdentifierValid && Boolean(operatorValue) && Boolean(selectedCircle);

  const identifierError = useMemo(() => {
    if (!identifierTouched || identifier.length === 0) return undefined;
    if (isDth && !DTH_SUBSCRIBER_REGEX.test(identifier)) {
      return 'Enter a valid 10–12 digit DTH subscriber ID.';
    }
    if (!isDth && !MOBILE_REGEX.test(identifier)) {
      return 'Enter a valid 10-digit Indian mobile number starting with 6–9.';
    }
    return undefined;
  }, [identifierTouched, identifier, isDth]);

  const amountError = useMemo(() => {
    if (!amountTouched || amountText.length === 0) return undefined;
    if (numericAmount < MINIMUM_RECHARGE_AMOUNT) {
      return `Minimum recharge amount is ₹${MINIMUM_RECHARGE_AMOUNT}.`;
    }
    return undefined;
  }, [amountTouched, amountText, numericAmount]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        balanceQuery.refetch(),
        kycQuery.refetch(),
        recentQuery.refetch(),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  }, [balanceQuery, kycQuery, recentQuery]);

  const handleTabChange = useCallback(
    (nextType: RechargeType) => {
      if (nextType === rechargeType) return;
      void tapLight();
      const switchingMobileToDth = rechargeType !== 'dth' && nextType === 'dth';
      const switchingDthToMobile = rechargeType === 'dth' && nextType !== 'dth';

      setRechargeType(nextType);
      setOperatorValue('');
      setSelectedCircle(null);
      setSelectedPlan(null);
      setAmountText('');
      setAmountTouched(false);
      setFormError(null);
      if (switchingMobileToDth || switchingDthToMobile) {
        setIdentifier('');
        setIdentifierTouched(false);
      }
    },
    [rechargeType],
  );

  const handleIdentifierChange = useCallback(
    (raw: string) => {
      const maxLen = isDth ? 12 : 10;
      const digits = raw.replace(/\D/g, '').slice(0, maxLen);
      setIdentifier(digits);
      setFormError(null);
      if (digits.length === maxLen) {
        setIdentifierTouched(true);
      }
    },
    [isDth],
  );

  const handleOperatorSelect = useCallback((op: OperatorOption) => {
    void tapLight();
    setOperatorValue(op.value);
    setSelectedPlan(null);
    setFormError(null);
  }, []);

  const handleCircleSelect = useCallback((circle: CircleOption) => {
    void tapLight();
    setSelectedCircle(circle);
    setSelectedPlan(null);
    setCircleSheetVisible(false);
    setCircleSearch('');
    setFormError(null);
  }, []);

  const handleAmountChange = useCallback((raw: string) => {
    const cleaned = sanitizeAmountInput(raw);
    setAmountText(cleaned);
    setSelectedPlan(null);
    setFormError(null);
  }, []);

  const handleQuickAmountPress = useCallback((amt: number) => {
    void tapLight();
    setAmountText(String(amt));
    setAmountTouched(true);
    setSelectedPlan(null);
    setFormError(null);
  }, []);

  const handleSelectPlan = useCallback((plan: RechargePlan) => {
    void tapLight();
    setSelectedPlan(plan);
    setAmountText(String(plan.amount));
    setAmountTouched(true);
    setFormError(null);
    setPlansSheetVisible(false);
  }, []);

  const handleEnterManualFallback = useCallback(() => {
    setPlansSheetVisible(false);
    setTimeout(() => {
      amountInputRef.current?.focus();
    }, 250);
  }, []);

  const handleProceed = useCallback(() => {
    setFormError(null);
    setIdentifierTouched(true);
    setAmountTouched(true);

    if (!kycApproved) {
      void notifyWarning();
      setFormError(
        'KYC verification is required before recharging. Tap Verify KYC above to continue.',
      );
      return;
    }

    if (!isIdentifierValid) {
      void notifyWarning();
      setFormError(
        isDth
          ? 'Please enter a valid 10–12 digit DTH subscriber ID.'
          : 'Please enter a valid 10-digit mobile number starting with 6–9.',
      );
      return;
    }

    if (!operatorValue) {
      void notifyWarning();
      setFormError(
        isDth ? 'Please select a DTH operator.' : 'Please select an operator.',
      );
      return;
    }

    if (isPrepaid && !selectedCircle) {
      void notifyWarning();
      setFormError('Please select your telecom circle.');
      return;
    }

    if (!isAmountValid) {
      void notifyWarning();
      setFormError(`Minimum recharge amount is ₹${MINIMUM_RECHARGE_AMOUNT}.`);
      return;
    }

    if (isOffline) {
      void notifyWarning();
      setFormError('You are offline. Please reconnect to internet to recharge.');
      return;
    }

    if (isInsufficientBalance) {
      void notifyWarning();
      setFormError(
        `Insufficient Smart Wallet balance. Add ${formatMoney(
          discount.netAmount - (smartWalletBalance ?? 0),
          'INR',
          2,
        )} to continue.`,
      );
      return;
    }

    void tapMedium();
    setConfirmError(null);
    setConfirmNetworkWarning(false);
    setConfirmSheetVisible(true);
  }, [
    kycApproved,
    isIdentifierValid,
    isDth,
    operatorValue,
    isPrepaid,
    selectedCircle,
    isAmountValid,
    isOffline,
    isInsufficientBalance,
    discount.netAmount,
    smartWalletBalance,
  ]);

  const handleConfirmRecharge = useCallback(async () => {
    // Synchronous guard against rapid double-taps
    if (inFlightRef.current || initiateMutation.isPending) {
      return;
    }

    if (isInsufficientBalance || !operatorValue || !isAmountValid || !isIdentifierValid) {
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    setConfirmError(null);
    setConfirmNetworkWarning(false);
    void tapMedium();

    const payload: InitiateRechargePayload = {
      mobileNumber: identifier,
      operator: operatorValue,
      circle: isPrepaid && selectedCircle ? selectedCircle.numericCode : 'NA',
      amount: discount.originalAmount,
      rechargeType,
      planId: selectedPlan?.planId ?? '',
      planDescription:
        selectedPlan?.description ||
        selectedPlan?.benefits ||
        selectedPlan?.name ||
        '',
      paymentMethod: 'wallet',
      billDetails: {},
    };

    try {
      const response = await initiateMutation.mutateAsync(payload);
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance });
      void queryClient.invalidateQueries({ queryKey: queryKeys.recharge.all });

      if (response.success && response.data?.rechargeId) {
        void notifySuccess();
        setConfirmSheetVisible(false);
        const rechargeId = response.data.rechargeId;
        router.push(`/recharge/status/${encodeURIComponent(rechargeId)}` as Href);
        return;
      }

      void notifyError();
      setConfirmError(
        response.message || 'Recharge could not be started. Please check your details.',
      );
    } catch (error) {
      if (isAmbiguousNetworkError(error)) {
        void notifyWarning();
        setConfirmNetworkWarning(true);
        void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance });
        void queryClient.invalidateQueries({ queryKey: queryKeys.recharge.all });
      } else {
        void notifyError();
        const parsed = extractApiError(
          error,
          'Recharge could not be completed. Please try again.',
        );
        setConfirmError(parsed.message);
        void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance });
        void queryClient.invalidateQueries({ queryKey: queryKeys.recharge.all });
      }
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }, [
    initiateMutation,
    isInsufficientBalance,
    operatorValue,
    isAmountValid,
    isIdentifierValid,
    identifier,
    isPrepaid,
    selectedCircle,
    discount.originalAmount,
    rechargeType,
    selectedPlan,
    queryClient,
  ]);

  const handleCloseConfirmSheet = useCallback(() => {
    if (inFlightRef.current || initiateMutation.isPending) {
      return;
    }
    setConfirmSheetVisible(false);
    setConfirmError(null);
    setConfirmNetworkWarning(false);
  }, [initiateMutation.isPending]);

  const handleOpenHistoryFromWarning = useCallback(() => {
    setConfirmSheetVisible(false);
    setConfirmNetworkWarning(false);
    setConfirmError(null);
    router.push(RECHARGE_HISTORY_ROUTE);
  }, []);

  if (!isAuthenticated) {
    return (
      <Screen
        scroll
        edges={[]}
        offline={isOffline}
        contentContainerStyle={styles.guestContainer}
      >
        <AuthGateCard
          title="Sign in for Recharge & Bills"
          description="Pay mobile prepaid, postpaid bills, and DTH recharges instantly from your Smart Wallet with active-member discounts."
          icon={
            <Smartphone size={24} color={colors.brand.solid} strokeWidth={2} />
          }
        />
      </Screen>
    );
  }

  const isSubmitting = initiateMutation.isPending || submitting;

  return (
    <Screen
      scroll
      edges={[]}
      keyboardAvoiding
      offline={isOffline}
      refreshing={isRefreshing}
      onRefresh={() => {
        void handleRefresh();
      }}
      contentContainerStyle={styles.container}
    >
      {/* Smart Wallet Balance Pill + History Action */}
      <View style={styles.topRow}>
        <Pressable
          onPress={() => router.push(WALLET_TOPUP_ROUTE)}
          accessibilityRole="button"
          accessibilityLabel="Smart Wallet balance, tap to top up"
          style={({ pressed }) => [
            styles.walletPill,
            pressed && styles.pressedScale,
          ]}
        >
          <View style={styles.walletIconCircle}>
            <Wallet size={15} color={colors.brand.solid} strokeWidth={2.2} />
          </View>
          <View style={styles.walletTextWrap}>
            <Text style={styles.walletLabel}>Smart Wallet</Text>
            {balanceQuery.isLoading ? (
              <SkeletonBlock width={68} height={15} />
            ) : (
              <Text style={styles.walletAmount} numberOfLines={1}>
                {smartWalletBalance !== null
                  ? formatMoney(
                      smartWalletBalance,
                      'INR',
                      getDecimalPlaces(smartWalletBalance),
                    )
                  : '₹—'}
              </Text>
            )}
          </View>
          <View style={styles.topUpChip}>
            <Plus size={12} color={colors.white} strokeWidth={2.8} />
            <Text style={styles.topUpChipText}>Top Up</Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => router.push(RECHARGE_HISTORY_ROUTE)}
          accessibilityRole="button"
          accessibilityLabel="Recharge history"
          style={({ pressed }) => [
            styles.historyPill,
            pressed && styles.pressedScale,
          ]}
        >
          <History size={18} color={colors.slate[700]} strokeWidth={2} />
          <Text style={styles.historyPillText}>History</Text>
        </Pressable>
      </View>

      {/* KYC Reminder Banner */}
      {showKycBanner ? (
        <Pressable
          onPress={() => router.push(ACCOUNT_KYC_ROUTE)}
          accessibilityRole="button"
          accessibilityLabel="Complete KYC verification to recharge"
          style={({ pressed }) => [
            styles.kycBanner,
            pressed && styles.pressedScale,
          ]}
        >
          <View style={styles.kycIconWrap}>
            <ShieldAlert size={20} color={colors.warning.text} strokeWidth={2.1} />
          </View>
          <View style={styles.kycTextWrap}>
            <Text style={styles.kycTitle}>KYC verification required</Text>
            <Text style={styles.kycSubtitle}>
              Verify your KYC to unlock instant mobile & DTH recharges.
            </Text>
          </View>
          <View style={styles.kycActionChip}>
            <Text style={styles.kycActionText}>Verify</Text>
            <ChevronRight size={14} color={colors.white} strokeWidth={2.5} />
          </View>
        </Pressable>
      ) : null}

      {/* Recharge Type Segmented Tabs */}
      <SegmentedTabs
        options={RECHARGE_TYPE_TABS}
        value={rechargeType}
        onChange={handleTabChange}
        variant="elevated"
      />

      {/* Main Recharge Form Card */}
      <Card style={styles.formCard}>
        {/* Mobile / Subscriber ID */}
        <Input
          label={isDth ? 'DTH Subscriber ID / VC Number' : 'Mobile Number'}
          required
          value={identifier}
          onChangeText={handleIdentifierChange}
          onBlur={() => setIdentifierTouched(true)}
          placeholder={
            isDth ? 'Enter 10–12 digit subscriber ID' : 'Enter 10-digit mobile number'
          }
          keyboardType="number-pad"
          maxLength={isDth ? 12 : 10}
          error={identifierError}
          helperText={
            isDth
              ? 'Find your subscriber ID on the set-top box or TV screen.'
              : isPostpaid
                ? 'Pay your postpaid bill directly from Smart Wallet.'
                : undefined
          }
          leftIcon={
            isDth ? (
              <Tv size={18} color={colors.slate[500]} strokeWidth={2} />
            ) : (
              <View style={styles.countryPrefix}>
                <Text style={styles.countryPrefixText}>+91</Text>
              </View>
            )
          }
          rightElement={
            identifier.length > 0 ? (
              <View style={styles.inputRightRow}>
                {isIdentifierValid ? (
                  <CheckCircle2
                    size={18}
                    color={colors.success.solid}
                    strokeWidth={2.2}
                  />
                ) : null}
                <Pressable
                  onPress={() => {
                    setIdentifier('');
                    setIdentifierTouched(false);
                    setSelectedPlan(null);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Clear number"
                >
                  <X size={16} color={colors.slate[400]} strokeWidth={2.2} />
                </Pressable>
              </View>
            ) : undefined
          }
          style={styles.monoInput}
        />

        {/* Operator Grid Chips */}
        <View style={styles.sectionBlock}>
          <View style={styles.labelRow}>
            <Text style={styles.fieldLabel}>
              {isDth ? 'DTH Operator' : 'Operator'}
              <Text style={styles.requiredMark}> *</Text>
            </Text>
            {isActiveMember ? (
              <Badge label="Active member discounts ON" tone="success" />
            ) : (
              <Text style={styles.subtleHint}>Upfront % for active members</Text>
            )}
          </View>

          <View style={styles.operatorGrid}>
            {operators.map((op) => {
              const selected = op.value === operatorValue;
              return (
                <Pressable
                  key={op.value}
                  onPress={() => handleOperatorSelect(op)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${op.label}${
                    op.discountRate > 0 ? `, ${op.discountRate}% off for active members` : ''
                  }`}
                  style={({ pressed }) => [
                    styles.operatorChip,
                    selected && {
                      borderColor: colors.brand.solid,
                      backgroundColor: colors.brand.softBg,
                    },
                    pressed && styles.pressedScale,
                  ]}
                >
                  <View style={styles.operatorChipTop}>
                    <View
                      style={[
                        styles.operatorMonogram,
                        {
                          backgroundColor: op.softBg,
                          borderColor: selected ? colors.brand.solid : op.softBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.operatorMonogramText,
                          { color: op.accentColor },
                        ]}
                        numberOfLines={1}
                      >
                        {op.shortCode}
                      </Text>
                    </View>
                    {selected ? (
                      <CheckCircle2
                        size={16}
                        color={colors.brand.solid}
                        strokeWidth={2.4}
                      />
                    ) : null}
                  </View>

                  <Text
                    style={[
                      styles.operatorName,
                      selected && styles.operatorNameSelected,
                    ]}
                    numberOfLines={1}
                  >
                    {op.label}
                  </Text>

                  {op.discountRate > 0 ? (
                    <Text
                      style={[
                        styles.operatorDiscount,
                        isActiveMember
                          ? styles.operatorDiscountActive
                          : styles.operatorDiscountMuted,
                      ]}
                      numberOfLines={1}
                    >
                      {isActiveMember
                        ? `${op.discountRate}% OFF`
                        : `${op.discountRate}% member off`}
                    </Text>
                  ) : (
                    <Text style={styles.operatorDiscountNone} numberOfLines={1}>
                      No upfront off
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Circle Picker (Prepaid only — auto-detection disabled on server) */}
        {isPrepaid ? (
          <View style={styles.sectionBlock}>
            <Text style={styles.fieldLabel}>
              Telecom Circle<Text style={styles.requiredMark}> *</Text>
            </Text>
            <Pressable
              onPress={() => {
                void tapLight();
                setCircleSearch('');
                setCircleSheetVisible(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={
                selectedCircle
                  ? `Circle: ${selectedCircle.label}. Tap to change.`
                  : 'Select telecom circle'
              }
              style={({ pressed }) => [
                styles.pickerTrigger,
                selectedCircle && styles.pickerTriggerSelected,
                pressed && styles.pressedScale,
              ]}
            >
              <MapPin
                size={18}
                color={selectedCircle ? colors.brand.solid : colors.slate[400]}
                strokeWidth={2}
              />
              <View style={styles.pickerTextWrap}>
                <Text
                  style={[
                    styles.pickerValue,
                    !selectedCircle && styles.pickerPlaceholder,
                  ]}
                  numberOfLines={1}
                >
                  {selectedCircle
                    ? selectedCircle.label
                    : 'Select your circle manually'}
                </Text>
                {selectedCircle ? (
                  <Text style={styles.pickerSubtext}>
                    {selectedCircle.textCode} • Manual selection
                  </Text>
                ) : null}
              </View>
              <ChevronDown size={18} color={colors.slate[500]} strokeWidth={2} />
            </Pressable>
          </View>
        ) : null}

        {/* Amount + Browse Plans */}
        <View style={styles.sectionBlock}>
          <View style={styles.labelRow}>
            <Text style={styles.fieldLabel}>
              Amount<Text style={styles.requiredMark}> *</Text>
            </Text>
            {isPrepaid ? (
              <Pressable
                onPress={() => {
                  if (!canBrowsePlans) {
                    setIdentifierTouched(true);
                    setFormError(
                      'Enter mobile number, operator, and circle first to browse plans.',
                    );
                    return;
                  }
                  void tapLight();
                  setFormError(null);
                  setPlansSheetVisible(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Browse prepaid plans"
                style={({ pressed }) => [
                  styles.browsePlansBtn,
                  !canBrowsePlans && styles.browsePlansBtnMuted,
                  pressed && styles.pressedScale,
                ]}
              >
                <Sparkles
                  size={13}
                  color={canBrowsePlans ? colors.brand.solid : colors.slate[400]}
                  strokeWidth={2.2}
                />
                <Text
                  style={[
                    styles.browsePlansText,
                    !canBrowsePlans && styles.browsePlansTextMuted,
                  ]}
                >
                  Browse Plans
                </Text>
              </Pressable>
            ) : null}
          </View>

          <Input
            ref={amountInputRef}
            value={amountText}
            onChangeText={handleAmountChange}
            onBlur={() => setAmountTouched(true)}
            placeholder={`Enter amount (min ₹${MINIMUM_RECHARGE_AMOUNT})`}
            keyboardType="decimal-pad"
            error={amountError}
            leftIcon={
              <IndianRupee size={18} color={colors.slate[600]} strokeWidth={2.2} />
            }
            rightElement={
              selectedPlan ? (
                <Badge label="Plan" tone="accent" />
              ) : amountText.length > 0 ? (
                <Pressable
                  onPress={() => {
                    setAmountText('');
                    setSelectedPlan(null);
                    setAmountTouched(false);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Clear amount"
                >
                  <X size={16} color={colors.slate[400]} strokeWidth={2.2} />
                </Pressable>
              ) : undefined
            }
            style={styles.amountInputText}
          />

          {/* Selected plan summary chip */}
          {selectedPlan ? (
            <View style={styles.selectedPlanBanner}>
              <Zap size={14} color={colors.brand.solid} strokeWidth={2.2} />
              <Text style={styles.selectedPlanText} numberOfLines={2}>
                {selectedPlan.validity ? `${selectedPlan.validity} • ` : ''}
                {selectedPlan.benefits ||
                  selectedPlan.description ||
                  selectedPlan.name ||
                  `Plan ₹${selectedPlan.amount}`}
              </Text>
            </View>
          ) : null}

          {/* Quick amount chips */}
          <View style={styles.quickAmountsRow}>
            {quickAmounts.map((amt) => {
              const active = numericAmount === amt && amountText !== '';
              return (
                <Pressable
                  key={amt}
                  onPress={() => handleQuickAmountPress(amt)}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.quickAmountChip,
                    active && styles.quickAmountChipActive,
                    pressed && styles.pressedScale,
                  ]}
                >
                  <Text
                    style={[
                      styles.quickAmountText,
                      active && styles.quickAmountTextActive,
                    ]}
                  >
                    ₹{amt}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Live upfront discount & wallet debit preview */}
          {isAmountValid && selectedOperator ? (
            <View style={styles.livePreviewBox}>
              <View style={styles.livePreviewRow}>
                <Text style={styles.livePreviewLabel}>Pay from Smart Wallet</Text>
                <Text style={styles.livePreviewValue}>
                  {formatMoney(
                    discount.netAmount,
                    'INR',
                    getDecimalPlaces(discount.netAmount),
                  )}
                </Text>
              </View>
              {discount.isApplied ? (
                <View style={styles.livePreviewRow}>
                  <Text style={styles.liveSavingsLabel}>
                    Active-member discount ({discount.discountRate}%)
                  </Text>
                  <Text style={styles.liveSavingsValue}>
                    −{formatMoney(discount.discountAmount, 'INR', 2)}
                  </Text>
                </View>
              ) : selectedOperator.discountRate > 0 && !isActiveMember ? (
                <Text style={styles.liveInactiveHint}>
                  Active members receive {selectedOperator.discountRate}% (
                  {formatMoney(
                    Math.round(
                      ((discount.originalAmount * selectedOperator.discountRate) /
                        100) *
                        100,
                    ) / 100,
                    'INR',
                    2,
                  )}
                  ) instant discount on eligible recharges.
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* Insufficient balance inline nudge */}
          {isInsufficientBalance && smartWalletBalance !== null ? (
            <View style={styles.insufficientBox}>
              <AlertTriangle
                size={15}
                color={colors.warning.text}
                strokeWidth={2.2}
              />
              <Text style={styles.insufficientText}>
                Balance short by{' '}
                {formatMoney(discount.netAmount - smartWalletBalance, 'INR', 2)}
              </Text>
              <Pressable
                onPress={() => router.push(WALLET_TOPUP_ROUTE)}
                hitSlop={6}
              >
                <Text style={styles.insufficientLink}>Top Up</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {formError ? (
          <View style={styles.formErrorBox} accessibilityRole="alert">
            <AlertTriangle
              size={15}
              color={colors.danger.text}
              strokeWidth={2.2}
            />
            <Text style={styles.formErrorText}>{formError}</Text>
          </View>
        ) : null}

        <Button
          title={
            isAmountValid && selectedOperator
              ? `Continue • ${formatMoney(
                  discount.netAmount,
                  'INR',
                  getDecimalPlaces(discount.netAmount),
                )}`
              : 'Continue to Confirm'
          }
          onPress={handleProceed}
          variant="primary"
          fullWidth
          rightIcon={<ArrowRight size={18} color={colors.white} strokeWidth={2.2} />}
        />

        <View style={styles.trustFootnote}>
          <Wallet size={13} color={colors.slate[500]} strokeWidth={2} />
          <Text style={styles.trustFootnoteText}>
            Smart Wallet only • Auto-refund on failed recharge
          </Text>
        </View>
      </Card>

      {/* Recent Recharges Preview */}
      {recentRecharges.length > 0 ? (
        <View style={styles.recentSection}>
          <View style={styles.recentHeader}>
            <Text style={styles.recentTitle}>Recent Recharges</Text>
            <Pressable
              onPress={() => router.push(RECHARGE_HISTORY_ROUTE)}
              hitSlop={8}
              style={styles.seeAllBtn}
            >
              <Text style={styles.seeAllText}>See All</Text>
              <ChevronRight
                size={15}
                color={colors.brand.solid}
                strokeWidth={2.3}
              />
            </Pressable>
          </View>

          <Card padded={false} style={styles.recentCard}>
            {recentRecharges.map((item, index) => {
              const opMeta = findOperatorOption(item.operator);
              const statusMeta = getRechargeStatusMeta(item.status);
              const netPaid = item.netAmount ?? item.amount;
              return (
                <Pressable
                  key={item._id}
                  onPress={() =>
                    router.push(
                      `/recharge/status/${encodeURIComponent(item._id)}` as Href,
                    )
                  }
                  style={({ pressed }) => [
                    styles.recentRow,
                    index < recentRecharges.length - 1 && styles.recentRowDivider,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View
                    style={[
                      styles.recentMonogram,
                      {
                        backgroundColor: opMeta?.softBg ?? colors.slate[100],
                        borderColor: opMeta?.softBorder ?? colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.recentMonogramText,
                        { color: opMeta?.accentColor ?? colors.slate[700] },
                      ]}
                    >
                      {opMeta?.shortCode ?? 'R'}
                    </Text>
                  </View>

                  <View style={styles.recentInfo}>
                    <Text style={styles.recentNumber} numberOfLines={1}>
                      {item.mobileNumber}
                    </Text>
                    <Text style={styles.recentMeta} numberOfLines={1}>
                      {opMeta?.label ?? item.operator}
                      {item.createdAt ? ` • ${formatHistoryDate(item.createdAt)}` : ''}
                    </Text>
                  </View>

                  <View style={styles.recentRight}>
                    <Text style={styles.recentAmount}>
                      {formatMoney(netPaid, 'INR', getDecimalPlaces(netPaid))}
                    </Text>
                    <Badge label={statusMeta.label} tone={statusMeta.tone} />
                  </View>
                </Pressable>
              );
            })}
          </Card>
        </View>
      ) : null}

      {/* Searchable Circle Picker BottomSheet */}
      <BottomSheet
        visible={circleSheetVisible}
        onClose={() => setCircleSheetVisible(false)}
        title="Select Telecom Circle"
        subtitle="Circle auto-detection is off — pick your circle manually"
        scroll={false}
        keyboardAvoiding
        maxHeight="82%"
      >
        <Input
          value={circleSearch}
          onChangeText={setCircleSearch}
          placeholder="Search state, city, or code (e.g. Maharashtra, DL)…"
          leftIcon={<Search size={17} color={colors.slate[400]} strokeWidth={2} />}
          rightElement={
            circleSearch.length > 0 ? (
              <Pressable onPress={() => setCircleSearch('')} hitSlop={8}>
                <X size={16} color={colors.slate[400]} strokeWidth={2.2} />
              </Pressable>
            ) : undefined
          }
          containerStyle={styles.circleSearchInput}
        />

        <FlatList
          data={filteredCircles}
          keyExtractor={(item) => item.numericCode}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.circleListContent}
          ListEmptyComponent={
            <EmptyState
              title="No matching circle"
              description="Try searching by state name or short code."
              style={styles.compactEmpty}
            />
          }
          renderItem={({ item }) => {
            const isSelected = selectedCircle?.numericCode === item.numericCode;
            return (
              <Pressable
                onPress={() => handleCircleSelect(item)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                style={({ pressed }) => [
                  styles.circleRow,
                  isSelected && styles.circleRowSelected,
                  pressed && styles.rowPressed,
                ]}
              >
                <View style={styles.circleCodeBadge}>
                  <Text style={styles.circleCodeText}>{item.textCode}</Text>
                </View>
                <View style={styles.circleRowTextWrap}>
                  <Text
                    style={[
                      styles.circleRowLabel,
                      isSelected && styles.circleRowLabelSelected,
                    ]}
                  >
                    {item.label}
                  </Text>
                </View>
                {isSelected ? (
                  <CheckCircle2
                    size={18}
                    color={colors.brand.solid}
                    strokeWidth={2.4}
                  />
                ) : null}
              </Pressable>
            );
          }}
        />
      </BottomSheet>

      {/* Browse Plans BottomSheet */}
      <BottomSheet
        visible={plansSheetVisible}
        onClose={() => setPlansSheetVisible(false)}
        title={`Plans for ${selectedOperator?.label ?? 'Prepaid'}`}
        subtitle={
          selectedCircle ? `${identifier} • ${selectedCircle.label}` : identifier
        }
        scroll={false}
        maxHeight="84%"
        footer={
          <Button
            title="Enter Amount Manually"
            variant="secondary"
            fullWidth
            onPress={handleEnterManualFallback}
          />
        }
      >
        {plansQuery.isLoading ? (
          <View style={styles.plansLoadingWrap}>
            {[0, 1, 2].map((i) => (
              <Card key={i} style={styles.planSkeleton}>
                <SkeletonBlock width="35%" height={20} />
                <SkeletonBlock width="90%" height={13} />
                <SkeletonBlock width="65%" height={13} />
              </Card>
            ))}
          </View>
        ) : plansQuery.isError || (plansQuery.data?.data.length ?? 0) === 0 ? (
          <EmptyState
            icon={<Sparkles size={24} color={colors.slate[500]} strokeWidth={1.8} />}
            title="Plans unavailable right now"
            description={
              plansQuery.data?.message ||
              'Live plans are not available for this operator at the moment. You can enter any recharge amount (min ₹10) manually.'
            }
            actionLabel="Enter Amount Manually"
            onAction={handleEnterManualFallback}
            style={styles.compactEmpty}
          />
        ) : (
          <FlatList
            data={plansQuery.data?.data ?? []}
            keyExtractor={(item, idx) => item.planId || `${item.amount}-${idx}`}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.plansListContent}
            renderItem={({ item }) => {
              const planDiscount = calculateRechargeDiscount(
                operatorValue,
                item.amount,
                isActiveMember,
              );
              const isSelected = selectedPlan?.planId === item.planId;
              return (
                <Pressable
                  onPress={() => handleSelectPlan(item)}
                  style={({ pressed }) => [
                    styles.planCard,
                    isSelected && styles.planCardSelected,
                    pressed && styles.pressedScale,
                  ]}
                >
                  <View style={styles.planCardHeader}>
                    <Text style={styles.planAmount}>
                      {formatMoney(item.amount, 'INR', getDecimalPlaces(item.amount))}
                    </Text>
                    <View style={styles.planBadgesRow}>
                      {item.validity ? (
                        <Badge label={item.validity} tone="neutral" />
                      ) : null}
                      {planDiscount.isApplied ? (
                        <Badge
                          label={`Save ₹${planDiscount.discountAmount.toFixed(
                            getDecimalPlaces(planDiscount.discountAmount),
                          )}`}
                          tone="success"
                        />
                      ) : null}
                    </View>
                  </View>
                  {item.benefits ? (
                    <Text style={styles.planBenefits}>{item.benefits}</Text>
                  ) : null}
                  {item.description ? (
                    <Text style={styles.planDescription}>{item.description}</Text>
                  ) : null}
                </Pressable>
              );
            }}
          />
        )}
      </BottomSheet>

      {/* Confirmation BottomSheet */}
      <BottomSheet
        visible={confirmSheetVisible}
        onClose={handleCloseConfirmSheet}
        title="Confirm Recharge"
        subtitle="Review details carefully before paying from Smart Wallet"
        dismissOnBackdropPress={!isSubmitting}
        showCloseButton={!isSubmitting}
        footer={
          confirmNetworkWarning ? (
            <View style={styles.confirmFooterStack}>
              <Button
                title="View Recharge History"
                variant="primary"
                fullWidth
                onPress={handleOpenHistoryFromWarning}
              />
              <Button
                title="Close"
                variant="secondary"
                fullWidth
                onPress={handleCloseConfirmSheet}
              />
            </View>
          ) : (
            <View style={styles.confirmFooterStack}>
              <Button
                title={
                  isSubmitting
                    ? 'Processing Recharge…'
                    : `Pay ${formatMoney(
                        discount.netAmount,
                        'INR',
                        getDecimalPlaces(discount.netAmount),
                      )} from Smart Wallet`
                }
                variant="primary"
                fullWidth
                loading={isSubmitting}
                disabled={isSubmitting || isInsufficientBalance}
                onPress={() => {
                  void handleConfirmRecharge();
                }}
              />
              {!isSubmitting ? (
                <Button
                  title="Edit Details"
                  variant="ghost"
                  size="sm"
                  fullWidth
                  onPress={handleCloseConfirmSheet}
                />
              ) : null}
            </View>
          )
        }
      >
        {/* Network interruption calm warning */}
        {confirmNetworkWarning ? (
          <View style={styles.ambiguousBanner} accessibilityRole="alert">
            <AlertTriangle
              size={22}
              color={colors.warning.text}
              strokeWidth={2.2}
            />
            <View style={styles.ambiguousTextWrap}>
              <Text style={styles.ambiguousTitle}>
                Connection interrupted — do not pay again yet
              </Text>
              <Text style={styles.ambiguousBody}>
                Your recharge request may still be processing on our server.
                Please check Recharge History first before trying again so you
                are never charged twice.
              </Text>
            </View>
          </View>
        ) : null}

        {confirmError ? (
          <View style={styles.confirmErrorBanner} accessibilityRole="alert">
            <AlertTriangle
              size={18}
              color={colors.danger.text}
              strokeWidth={2.2}
            />
            <Text style={styles.confirmErrorText}>{confirmError}</Text>
          </View>
        ) : null}

        {/* Summary details */}
        <Card variant="inset" style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Type</Text>
            <Badge label={getRechargeTypeLabel(rechargeType)} tone="info" />
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>
              {isDth ? 'Subscriber ID' : 'Mobile Number'}
            </Text>
            <Text style={styles.summaryValue}>{identifier}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Operator</Text>
            <Text style={styles.summaryValue}>
              {selectedOperator?.label ?? operatorValue}
            </Text>
          </View>
          {isPrepaid && selectedCircle ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Circle</Text>
              <Text style={styles.summaryValue}>
                {findCircleOption(selectedCircle.numericCode)?.label ??
                  getCircleLabel(selectedCircle.numericCode)}
              </Text>
            </View>
          ) : null}
          {selectedPlan ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Plan</Text>
              <Text style={styles.summaryValueMuted} numberOfLines={2}>
                {selectedPlan.validity ? `${selectedPlan.validity} • ` : ''}
                {selectedPlan.description || selectedPlan.benefits || 'Selected plan'}
              </Text>
            </View>
          ) : null}
        </Card>

        {/* Price breakdown */}
        <View style={styles.breakdownCard}>
          <Text style={styles.breakdownTitle}>Payment Breakdown</Text>

          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>Face Value</Text>
            <Text style={styles.breakdownAmount}>
              {formatMoney(discount.originalAmount, 'INR', 2)}
            </Text>
          </View>

          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>
              Active-Member Discount
              {discount.isApplied ? ` (${discount.discountRate}%)` : ''}
            </Text>
            <Text
              style={[
                styles.breakdownAmount,
                discount.isApplied
                  ? styles.breakdownDiscountText
                  : styles.breakdownMutedText,
              ]}
            >
              {discount.isApplied
                ? `−${formatMoney(discount.discountAmount, 'INR', 2)}`
                : '₹0.00'}
            </Text>
          </View>

          <View style={styles.breakdownDivider} />

          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownTotalLabel}>
              Net Debited (Smart Wallet)
            </Text>
            <Text style={styles.breakdownTotalValue}>
              {formatMoney(discount.netAmount, 'INR', 2)}
            </Text>
          </View>
        </View>

        {/* Wallet-only source pill */}
        <View style={styles.paymentMethodBox}>
          <View style={styles.paymentMethodLeft}>
            <View style={styles.walletIconCircle}>
              <Wallet size={16} color={colors.brand.solid} strokeWidth={2.2} />
            </View>
            <View>
              <Text style={styles.paymentMethodTitle}>Smart Wallet Only</Text>
              <Text style={styles.paymentMethodSub}>
                {smartWalletBalance !== null
                  ? `Available ${formatMoney(
                      smartWalletBalance,
                      'INR',
                      2,
                    )} → After ${formatMoney(remainingBalance ?? 0, 'INR', 2)}`
                  : 'Loading balance…'}
              </Text>
            </View>
          </View>
          <Badge label="Wallet" tone="accent" />
        </View>

        <View style={styles.safetyNote}>
          <ActivityIndicator
            size="small"
            color={colors.brand.solid}
            style={isSubmitting ? undefined : styles.hiddenSpinner}
          />
          <Text style={styles.safetyNoteText}>
            {isSubmitting
              ? 'Please keep this screen open while we confirm your recharge with the operator.'
              : 'Do not close the app while processing. Failed recharges are refunded automatically to your Smart Wallet.'}
          </Text>
        </View>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  guestContainer: {
    padding: spacing.lg,
    justifyContent: 'center',
  },
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
    gap: spacing.lg,
  },
  pressedScale: {
    opacity: 0.85,
  },
  rowPressed: {
    backgroundColor: colors.slate[50],
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  walletPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.xs + 2,
    paddingLeft: spacing.xs + 2,
    paddingRight: spacing.xs + 2,
    gap: spacing.sm,
    ...shadows.subtle,
  },
  walletIconCircle: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  walletLabel: {
    fontFamily: fonts.medium,
    fontSize: 10,
    lineHeight: 12,
    color: colors.text.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  walletAmount: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 19,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  topUpChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.brand.solid,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 7,
  },
  topUpChipText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.white,
  },
  historyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.white,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    height: 44,
    ...shadows.subtle,
  },
  historyPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.slate[700],
  },
  kycBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.warning.bg,
    borderWidth: 1,
    borderColor: colors.warning.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  kycIconWrap: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kycTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  kycTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.warning.text,
  },
  kycSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.slate[700],
    marginTop: 1,
  },
  kycActionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.warning.solid,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 6,
  },
  kycActionText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.white,
  },
  formCard: {
    gap: spacing.xl,
  },
  sectionBlock: {
    gap: spacing.sm,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  fieldLabel: {
    ...typography.label,
    color: colors.slate[700],
  },
  requiredMark: {
    color: colors.danger.solid,
  },
  subtleHint: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.text.muted,
  },
  countryPrefix: {
    paddingRight: spacing.sm,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  countryPrefixText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.slate[700],
  },
  monoInput: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
    letterSpacing: 0.6,
    fontVariant: ['tabular-nums'],
  },
  inputRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  operatorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  operatorChip: {
    width: '48.5%',
    flexGrow: 1,
    minWidth: 140,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 4,
  },
  operatorChipTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  operatorMonogram: {
    minWidth: 32,
    height: 32,
    paddingHorizontal: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  operatorMonogramText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  operatorName: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text.primary,
  },
  operatorNameSelected: {
    color: colors.brand.softText,
  },
  operatorDiscount: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 14,
  },
  operatorDiscountActive: {
    color: colors.success.text,
  },
  operatorDiscountMuted: {
    color: colors.text.muted,
    fontFamily: fonts.medium,
  },
  operatorDiscountNone: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: colors.slate[400],
  },
  pickerTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  pickerTriggerSelected: {
    borderColor: colors.brand.softBorder,
    backgroundColor: colors.brand.softBg,
  },
  pickerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  pickerValue: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.text.primary,
  },
  pickerPlaceholder: {
    color: colors.slate[400],
    fontFamily: fonts.regular,
  },
  pickerSubtext: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.brand.softText,
    marginTop: 1,
  },
  browsePlansBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
  },
  browsePlansBtnMuted: {
    backgroundColor: colors.slate[100],
    borderColor: colors.border,
  },
  browsePlansText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.brand.solid,
  },
  browsePlansTextMuted: {
    color: colors.slate[500],
  },
  amountInputText: {
    fontFamily: fonts.bold,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
  },
  selectedPlanBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs + 2,
    backgroundColor: colors.brand.softBg,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
  },
  selectedPlanText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.brand.softText,
  },
  quickAmountsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
  },
  quickAmountChip: {
    backgroundColor: colors.slate[100],
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  quickAmountChipActive: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.solid,
  },
  quickAmountText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.slate[700],
    fontVariant: ['tabular-nums'],
  },
  quickAmountTextActive: {
    color: colors.brand.solid,
  },
  livePreviewBox: {
    backgroundColor: colors.slate[50],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  livePreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  livePreviewLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text.secondary,
  },
  livePreviewValue: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  liveSavingsLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.success.text,
  },
  liveSavingsValue: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.success.text,
    fontVariant: ['tabular-nums'],
  },
  liveInactiveHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text.muted,
  },
  insufficientBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.warning.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warning.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  insufficientText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.warning.text,
  },
  insufficientLink: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brand.solid,
  },
  formErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.danger.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  formErrorText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger.text,
  },
  trustFootnote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  trustFootnoteText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text.muted,
  },
  recentSection: {
    gap: spacing.sm,
  },
  recentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xxs,
  },
  recentTitle: {
    ...typography.subheading,
    color: colors.text.primary,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  seeAllText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brand.solid,
  },
  recentCard: {
    overflow: 'hidden',
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  recentRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  recentMonogram: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentMonogramText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  recentInfo: {
    flex: 1,
    minWidth: 0,
  },
  recentNumber: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  recentMeta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text.muted,
    marginTop: 2,
  },
  recentRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  recentAmount: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  circleSearchInput: {
    marginBottom: spacing.md,
  },
  circleListContent: {
    paddingBottom: spacing.xl,
  },
  circleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.slate[100],
  },
  circleRowSelected: {
    backgroundColor: colors.brand.softBg,
  },
  circleCodeBadge: {
    width: 42,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.slate[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleCodeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.slate[700],
  },
  circleRowTextWrap: {
    flex: 1,
  },
  circleRowLabel: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.text.primary,
  },
  circleRowLabelSelected: {
    fontFamily: fonts.semiBold,
    color: colors.brand.softText,
  },
  compactEmpty: {
    flex: 0,
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
  },
  plansLoadingWrap: {
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  planSkeleton: {
    gap: spacing.sm,
  },
  plansListContent: {
    gap: spacing.sm,
    paddingBottom: spacing.lg,
  },
  planCard: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.xs + 2,
  },
  planCardSelected: {
    borderColor: colors.brand.solid,
    backgroundColor: colors.brand.softBg,
  },
  planCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  planAmount: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  planBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  },
  planBenefits: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text.primary,
  },
  planDescription: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.text.muted,
  },
  confirmFooterStack: {
    gap: spacing.xs,
  },
  ambiguousBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    backgroundColor: colors.warning.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.warning.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  ambiguousTextWrap: {
    flex: 1,
    gap: 3,
  },
  ambiguousTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.warning.text,
  },
  ambiguousBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.slate[700],
  },
  confirmErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.danger.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger.border,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  confirmErrorText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger.text,
  },
  summaryCard: {
    gap: spacing.sm + 2,
    marginBottom: spacing.md,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  summaryLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text.muted,
  },
  summaryValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  summaryValueMuted: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text.secondary,
    textAlign: 'right',
  },
  breakdownCard: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    padding: spacing.lg,
    gap: spacing.sm + 2,
    marginBottom: spacing.md,
  },
  breakdownTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    marginBottom: 2,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  breakdownLabel: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text.secondary,
    flex: 1,
  },
  breakdownAmount: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  breakdownDiscountText: {
    color: colors.success.text,
  },
  breakdownMutedText: {
    color: colors.text.muted,
  },
  breakdownDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 2,
  },
  breakdownTotalLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text.primary,
  },
  breakdownTotalValue: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.brand.solid,
    fontVariant: ['tabular-nums'],
  },
  paymentMethodBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    backgroundColor: colors.brand.softBg,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  paymentMethodLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  paymentMethodTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text.primary,
  },
  paymentMethodSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.text.secondary,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  safetyNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  hiddenSpinner: {
    width: 0,
    opacity: 0,
  },
  safetyNoteText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text.muted,
  },
});
