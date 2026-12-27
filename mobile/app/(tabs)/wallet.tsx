import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  Banknote,
  Bike,
  Car,
  CheckCircle2,
  Clock,
  Coins,
  FileSpreadsheet,
  Home,
  Laptop,
  Plane,
  Plus,
  ReceiptText,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  ErrorState,
  GradientHeroCard,
  Input,
  ListRow,
  Screen,
  SectionHeader,
  SkeletonList,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  getRazorpayOrderStatus,
  isPaymentSettled,
  pendingPaymentMessage,
} from '@/services/razorpayService';
import {
  COINS_PER_RUPEE,
  FUND_LABELS,
  MIN_PAYOUT_INR,
  SPECIAL_INCOME_LABELS,
  calculatePayoutPreview,
  formatInr,
  getCoinBalance,
  getCommissionSummary,
  getKycStatus,
  getPayoutEligibility,
  getSpecialIncome,
  getUserFunds,
  getWalletBalance,
  withdrawFund,
  withdrawSpecialIncome,
  type FundType,
  type SpecialIncomeType,
} from '@/services/walletApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  usePendingPaymentStore,
  type PendingPaymentEntry,
} from '@/store/usePendingPaymentStore';
import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  statusTone,
  typography,
  type StatusTone,
} from '@/theme/tokens';
import { formatAmount } from '@/utils/format';
import { notifyError, notifySuccess, tapLight, tapMedium } from '@/utils/haptics';

interface WithdrawTarget {
  kind: 'fund' | 'special_income';
  key: FundType | SpecialIncomeType;
  label: string;
  available: number;
}

const FUND_ORDER: readonly FundType[] = [
  'mobileFund',
  'laptopFund',
  'bikeFund',
  'carFund',
  'houseFund',
  'travelFund',
];

const SPECIAL_ORDER: readonly SpecialIncomeType[] = [
  'leaderShipFund',
  'royaltyIncome',
  'rewardIncome',
];

function FundIcon({ type }: { type: FundType }): React.ReactElement {
  const iconProps = { size: 18, color: colors.brand.solid, strokeWidth: 2 };
  switch (type) {
    case 'mobileFund':
      return <Smartphone {...iconProps} />;
    case 'laptopFund':
      return <Laptop {...iconProps} />;
    case 'bikeFund':
      return <Bike {...iconProps} />;
    case 'carFund':
      return <Car {...iconProps} />;
    case 'houseFund':
      return <Home {...iconProps} />;
    case 'travelFund':
      return <Plane {...iconProps} />;
  }
}

function SpecialIcon({ type }: { type: SpecialIncomeType }): React.ReactElement {
  const iconProps = { size: 18, color: colors.info.solid, strokeWidth: 2 };
  switch (type) {
    case 'leaderShipFund':
      return <Award {...iconProps} />;
    case 'royaltyIncome':
      return <Sparkles {...iconProps} />;
    case 'rewardIncome':
      return <Trophy {...iconProps} />;
  }
}

function navigateTo(path: string): void {
  void tapLight();
  router.push(path as Href);
}

function formatKycBadge(status?: string | null): {
  label: string;
  tone: StatusTone;
} {
  if (!status) return { label: 'KYC Not Submitted', tone: 'neutral' };
  const s = status.toLowerCase();
  if (s === 'approved' || s === 'verified') {
    return { label: 'KYC Verified', tone: 'success' };
  }
  if (s === 'pending' || s === 'submitted') {
    return { label: 'KYC Pending', tone: 'pending' };
  }
  if (s === 'rejected') {
    return { label: 'KYC Rejected', tone: 'danger' };
  }
  return { label: status, tone: statusTone(status) };
}

function numberOrZero(val: unknown): number {
  const num = Number(val);
  return Number.isFinite(num) ? num : 0;
}

export default function WalletScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const queryClient = useQueryClient();

  const userId = user?.userId ?? '';

  const [refreshing, setRefreshing] = useState(false);
  const [pendingRecovery, setPendingRecovery] = useState<{
    entry: PendingPaymentEntry;
    message: string;
    checking: boolean;
  } | null>(null);
  const [recoveryResolvedBanner, setRecoveryResolvedBanner] = useState<string | null>(
    null,
  );
  const recoveryCheckInFlightRef = useRef(false);

  // Fund / Special Income withdrawal sheet state
  const [withdrawTarget, setWithdrawTarget] = useState<WithdrawTarget | null>(null);
  const [withdrawAmountText, setWithdrawAmountText] = useState('');
  const [withdrawNote, setWithdrawNote] = useState('');
  const [withdrawError, setWithdrawError] = useState('');
  const [withdrawSuccessMsg, setWithdrawSuccessMsg] = useState<string | null>(null);
  const [isConfirmingWithdraw, setIsConfirmingWithdraw] = useState(false);
  const withdrawInFlightRef = useRef(false);

  const balanceQuery = useQuery({
    queryKey: queryKeys.wallet.balance,
    queryFn: getWalletBalance,
    enabled: isAuthenticated,
  });

  const eligibilityQuery = useQuery({
    queryKey: queryKeys.payouts.eligibility,
    queryFn: getPayoutEligibility,
    enabled: isAuthenticated,
  });

  const coinsQuery = useQuery({
    queryKey: queryKeys.coins.balance,
    queryFn: getCoinBalance,
    enabled: isAuthenticated,
  });

  const commissionQuery = useQuery({
    queryKey: queryKeys.dashboard.packageSummary,
    queryFn: getCommissionSummary,
    enabled: isAuthenticated,
  });

  const fundsQuery = useQuery({
    queryKey: queryKeys.wallet.funds(userId),
    queryFn: () => getUserFunds(userId),
    enabled: isAuthenticated && Boolean(userId),
  });

  const specialIncomeQuery = useQuery({
    queryKey: queryKeys.wallet.specialIncome(userId),
    queryFn: () => getSpecialIncome(userId),
    enabled: isAuthenticated && Boolean(userId),
  });

  const kycQuery = useQuery({
    queryKey: queryKeys.kyc.status,
    queryFn: getKycStatus,
    enabled: isAuthenticated,
    retry: 0,
  });

  const checkPendingTopUps = useCallback(async () => {
    if (!isAuthenticated || !userId || recoveryCheckInFlightRef.current) {
      return;
    }

    const pendingList = usePendingPaymentStore
      .getState()
      .getPending(userId)
      .filter((entry) => entry.purpose === 'wallet_topup');

    if (pendingList.length === 0) {
      setPendingRecovery(null);
      return;
    }

    recoveryCheckInFlightRef.current = true;
    const latest = pendingList[0];
    setPendingRecovery({
      entry: latest,
      message: "We're confirming your payment — no need to pay again.",
      checking: true,
    });

    let settledFulfilled = false;
    let remainingEntry: PendingPaymentEntry | null = null;
    let remainingMessage =
      "We're confirming your payment — no need to pay again.";

    try {
      for (const entry of pendingList) {
        try {
          const view = await getRazorpayOrderStatus(entry.orderId, true);
          if (view && isPaymentSettled(view.status)) {
            usePendingPaymentStore.getState().clearPending(userId, entry.orderId);
            if (view.status === 'fulfilled') {
              settledFulfilled = true;
            } else if (view.status === 'needs_review') {
              setRecoveryResolvedBanner(
                view.message ||
                  'Your payment was received and is under review. No need to pay again.',
              );
            }
          } else {
            if (!remainingEntry) {
              remainingEntry = entry;
              remainingMessage = pendingPaymentMessage(view);
            }
          }
        } catch {
          if (!remainingEntry) {
            remainingEntry = entry;
            remainingMessage =
              "We're confirming your payment — no need to pay again.";
          }
        }
      }

      if (settledFulfilled) {
        setRecoveryResolvedBanner(
          'Your recent wallet top-up is confirmed and credited.',
        );
        void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.wallet.rechargeTransactions(),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.wallet.topUpHistory(),
        });
      }

      if (remainingEntry) {
        setPendingRecovery({
          entry: remainingEntry,
          message: remainingMessage,
          checking: false,
        });
      } else {
        setPendingRecovery(null);
      }
    } finally {
      recoveryCheckInFlightRef.current = false;
    }
  }, [isAuthenticated, queryClient, userId]);

  useFocusEffect(
    useCallback(() => {
      if (isAuthenticated && userId) {
        void checkPendingTopUps();
      }
    }, [checkPendingTopUps, isAuthenticated, userId]),
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.payouts.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.coins.all }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.dashboard.packageSummary,
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.kyc.status }),
        checkPendingTopUps(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [checkPendingTopUps, queryClient]);

  const parsedWithdrawAmount = useMemo(() => {
    const num = Number(withdrawAmountText.replace(/,/g, '').trim());
    return Number.isFinite(num) ? num : 0;
  }, [withdrawAmountText]);

  const withdrawPreview = useMemo(
    () => calculatePayoutPreview(parsedWithdrawAmount),
    [parsedWithdrawAmount],
  );

  const withdrawMutation = useMutation({
    retry: 0,
    mutationFn: async (params: {
      target: WithdrawTarget;
      amount: number;
      note: string;
    }) => {
      if (params.target.kind === 'fund') {
        return withdrawFund({
          fundType: params.target.key as FundType,
          amount: params.amount,
          adminNotes: params.note || undefined,
        });
      }
      return withdrawSpecialIncome({
        incomeType: params.target.key as SpecialIncomeType,
        amount: params.amount,
        adminNotes: params.note || undefined,
      });
    },
    onSuccess: (res) => {
      void notifySuccess();
      setWithdrawSuccessMsg(
        res.message || 'Withdrawal request submitted for admin approval.',
      );
      setWithdrawTarget(null);
      setWithdrawAmountText('');
      setWithdrawNote('');
      setWithdrawError('');
      setIsConfirmingWithdraw(false);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.wallet.funds(userId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.wallet.specialIncome(userId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.payouts.all });
    },
    onError: (err) => {
      void notifyError();
      setWithdrawError(
        extractApiError(err, 'Could not submit withdrawal request.').message,
      );
    },
    onSettled: () => {
      withdrawInFlightRef.current = false;
    },
  });

  const openWithdrawSheet = (target: WithdrawTarget): void => {
    void tapLight();
    setWithdrawTarget(target);
    setWithdrawAmountText(
      target.available >= MIN_PAYOUT_INR ? String(Math.floor(target.available)) : '',
    );
    setWithdrawNote('');
    setWithdrawError('');
    setIsConfirmingWithdraw(false);
  };

  const closeWithdrawSheet = (): void => {
    if (withdrawMutation.isPending) return;
    setWithdrawTarget(null);
    setWithdrawError('');
    setIsConfirmingWithdraw(false);
  };

  const handleReviewWithdraw = (): void => {
    if (!withdrawTarget) return;
    if (!Number.isFinite(parsedWithdrawAmount) || parsedWithdrawAmount <= 0) {
      setWithdrawError('Enter a valid amount.');
      return;
    }
    if (parsedWithdrawAmount < MIN_PAYOUT_INR) {
      setWithdrawError(`Minimum withdrawal amount is ₹${MIN_PAYOUT_INR}.`);
      return;
    }
    if (parsedWithdrawAmount > withdrawTarget.available) {
      setWithdrawError(
        `Amount cannot exceed available balance (${formatInr(withdrawTarget.available)}).`,
      );
      return;
    }
    setWithdrawError('');
    void tapLight();
    setIsConfirmingWithdraw(true);
  };

  const handleConfirmWithdraw = (): void => {
    if (!withdrawTarget || withdrawInFlightRef.current || withdrawMutation.isPending) {
      return;
    }
    withdrawInFlightRef.current = true;
    void tapMedium();
    withdrawMutation.mutate({
      target: withdrawTarget,
      amount: parsedWithdrawAmount,
      note: withdrawNote.trim(),
    });
  };

  if (!isAuthenticated) {
    return (
      <Screen
        scroll
        edges={[]}
        offline={isOffline}
        contentContainerStyle={styles.container}
      >
        <AuthGateCard
          title="Sign in to view your Wallet"
          description="Check balances, top up your Smart Wallet, send money, redeem coins, and request payouts."
          icon={<Wallet size={24} color={colors.brand.solid} strokeWidth={2} />}
        />
      </Screen>
    );
  }

  const isInitialLoading =
    balanceQuery.isLoading && !balanceQuery.data;

  if (isInitialLoading) {
    return (
      <Screen
        scroll
        edges={[]}
        offline={isOffline}
        contentContainerStyle={styles.container}
      >
        <SkeletonList count={4} />
      </Screen>
    );
  }

  if (balanceQuery.isError && !balanceQuery.data) {
    return (
      <Screen edges={[]} offline={isOffline}>
        <ErrorState
          title="Unable to load wallet"
          message={extractApiError(balanceQuery.error).message}
          onRetry={() => void handleRefresh()}
        />
      </Screen>
    );
  }

  const balance = balanceQuery.data?.balance ?? 0;
  const smartWalletBalance = balanceQuery.data?.smartWalletBalance ?? 0;
  const isActiveMember = balanceQuery.data?.isActiveMember ?? false;

  const eligibility = eligibilityQuery.data;
  const activeIncome = eligibility?.activeIncome ?? 0;
  const passiveIncome = eligibility?.passiveIncome ?? 0;
  const withdrawableAmount = eligibility?.withdrawableAmount ?? 0;

  const coinData = coinsQuery.data?.data;
  const coinBalance = coinData?.balance ?? 0;
  const coinInrValue = coinBalance / COINS_PER_RUPEE;

  const commission = commissionQuery.data?.data ?? null;
  const totalCommissions = numberOrZero(
    commission?.totalCommissions ?? commission?.totalEarned,
  );

  const funds = fundsQuery.data?.data ?? null;
  const specialIncome = specialIncomeQuery.data?.data ?? null;

  const kycBadge = formatKycBadge(kycQuery.data?.status ?? null);

  const fundItems = FUND_ORDER.map((key) => ({
    key,
    label: FUND_LABELS[key],
    amount: numberOrZero(funds?.[key]),
  }));
  const specialItems = SPECIAL_ORDER.map((key) => ({
    key,
    label: SPECIAL_INCOME_LABELS[key],
    amount: numberOrZero(specialIncome?.[key]),
  }));

  const hasAnyFunds = fundItems.some((item) => item.amount > 0);
  const hasAnySpecial = specialItems.some((item) => item.amount > 0);

  return (
    <Screen
      scroll
      edges={[]}
      offline={isOffline}
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
      contentContainerStyle={styles.container}
    >
      {/* Pending Razorpay Recovery Banner */}
      {pendingRecovery ? (
        <Card style={styles.recoveryBanner}>
          <View style={styles.recoveryRow}>
            <View style={styles.recoveryIconWrap}>
              <Clock size={18} color={colors.pending.text} strokeWidth={2.2} />
            </View>
            <View style={styles.recoveryTextCol}>
              <Text style={styles.recoveryTitle}>
                We&apos;re confirming your payment — no need to pay again
              </Text>
              <Text style={styles.recoveryDesc}>
                {pendingRecovery.message}
              </Text>
              <Text style={styles.recoveryMeta}>
                Order {pendingRecovery.entry.orderId}
                {pendingRecovery.entry.amountInr > 0
                  ? ` · ${formatInr(pendingRecovery.entry.amountInr)}`
                  : ''}
              </Text>
            </View>
          </View>
          <Button
            title={pendingRecovery.checking ? 'Checking…' : 'Check Status'}
            variant="outline"
            size="sm"
            loading={pendingRecovery.checking}
            disabled={pendingRecovery.checking}
            leftIcon={
              !pendingRecovery.checking ? (
                <RefreshCw size={14} color={colors.brand.solid} strokeWidth={2} />
              ) : undefined
            }
            onPress={() => void checkPendingTopUps()}
            style={styles.recoveryButton}
          />
        </Card>
      ) : null}

      {recoveryResolvedBanner ? (
        <Pressable
          onPress={() => setRecoveryResolvedBanner(null)}
          style={styles.resolvedBanner}
        >
          <CheckCircle2 size={18} color={colors.success.text} strokeWidth={2.2} />
          <Text style={styles.resolvedText}>{recoveryResolvedBanner}</Text>
        </Pressable>
      ) : null}

      {withdrawSuccessMsg ? (
        <Pressable
          onPress={() => setWithdrawSuccessMsg(null)}
          style={styles.resolvedBanner}
        >
          <CheckCircle2 size={18} color={colors.success.text} strokeWidth={2.2} />
          <Text style={styles.resolvedText}>{withdrawSuccessMsg}</Text>
        </Pressable>
      ) : null}

      {/* Hero Balance Card */}
      <GradientHeroCard variant="brand" rounded="xl">
        <View style={styles.heroTopRow}>
          <View style={styles.heroBadges}>
            <View style={styles.heroGlassPill}>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: isActiveMember
                      ? '#6EE7B7'
                      : '#FCD34D',
                  },
                ]}
              />
              <Text style={styles.heroGlassText}>
                {isActiveMember ? 'Active Member' : 'Free Member'}
              </Text>
            </View>
            <View style={styles.heroGlassPill}>
              <ShieldCheck size={12} color={colors.white} strokeWidth={2.2} />
              <Text style={styles.heroGlassText}>{kycBadge.label}</Text>
            </View>
          </View>
        </View>

        <Text style={styles.heroLabel}>Main Earnings Wallet</Text>
        <Text style={styles.heroBalance}>{formatInr(balance)}</Text>

        <View style={styles.smartStrip}>
          <View style={styles.smartStripText}>
            <Text style={styles.smartLabel}>Smart Wallet (Recharge & Send)</Text>
            <Text style={styles.smartValue}>{formatInr(smartWalletBalance)}</Text>
          </View>
          <Pressable
            onPress={() => navigateTo('/wallet/topup')}
            accessibilityRole="button"
            accessibilityLabel="Add money to Smart Wallet"
            style={({ pressed }) => [
              styles.smartTopUpPill,
              pressed && styles.pressedOpacity,
            ]}
          >
            <Plus size={14} color={colors.brand.solid} strokeWidth={2.6} />
            <Text style={styles.smartTopUpText}>Add</Text>
          </Pressable>
        </View>
      </GradientHeroCard>

      {/* Fintech Action Circles */}
      <Card style={styles.actionsCard}>
        <View style={styles.actionsRow}>
          {[
            {
              label: 'Top Up',
              icon: <Plus size={22} color={colors.brand.solid} strokeWidth={2.3} />,
              bg: colors.brand.softBg,
              border: colors.brand.softBorder,
              route: '/wallet/topup',
            },
            {
              label: 'Send',
              icon: <Send size={20} color={colors.info.solid} strokeWidth={2.2} />,
              bg: colors.info.bg,
              border: colors.info.border,
              route: '/wallet/transfer',
            },
            {
              label: 'Payout',
              icon: <Banknote size={21} color={colors.success.solid} strokeWidth={2.2} />,
              bg: colors.success.bg,
              border: colors.success.border,
              route: '/wallet/payout',
            },
            {
              label: 'Coins',
              icon: <Coins size={21} color={colors.pending.solid} strokeWidth={2.2} />,
              bg: colors.pending.bg,
              border: colors.pending.border,
              route: '/wallet/coins',
            },
          ].map((action) => (
            <Pressable
              key={action.label}
              onPress={() => navigateTo(action.route)}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              style={({ pressed }) => [
                styles.actionItem,
                pressed && styles.pressedOpacity,
              ]}
            >
              <View
                style={[
                  styles.actionCircle,
                  {
                    backgroundColor: action.bg,
                    borderColor: action.border,
                  },
                ]}
              >
                {action.icon}
              </View>
              <Text style={styles.actionLabel}>{action.label}</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      {/* Earnings Overview */}
      <View style={styles.section}>
        <SectionHeader
          title="Earnings Overview"
          actionLabel="Payout"
          onAction={() => navigateTo('/wallet/payout')}
        />
        <View style={styles.metricsRow}>
          <Card style={styles.metricCard}>
            <View style={[styles.metricIcon, { backgroundColor: colors.success.bg }]}>
              <ArrowDownLeft size={16} color={colors.success.solid} strokeWidth={2.2} />
            </View>
            <Text style={styles.metricLabel}>Active Income</Text>
            <Text style={styles.metricValue}>{formatInr(activeIncome)}</Text>
          </Card>

          <Card style={styles.metricCard}>
            <View style={[styles.metricIcon, { backgroundColor: colors.info.bg }]}>
              <TrendingUp size={16} color={colors.info.solid} strokeWidth={2.2} />
            </View>
            <Text style={styles.metricLabel}>Passive Income</Text>
            <Text style={styles.metricValue}>{formatInr(passiveIncome)}</Text>
          </Card>
        </View>

        <Card variant="inset" style={styles.withdrawableStrip}>
          <View style={styles.withdrawableLeft}>
            <Text style={styles.withdrawableLabel}>Currently Withdrawable</Text>
            <Text style={styles.withdrawableValue}>
              {formatInr(withdrawableAmount)}
            </Text>
          </View>
          <Badge
            label={eligibility?.isEligible ? 'Eligible' : 'Not Eligible'}
            tone={eligibility?.isEligible ? 'success' : 'pending'}
          />
        </Card>
      </View>

      {/* Reward Coins Card */}
      <GradientHeroCard
        variant="dark"
        rounded="lg"
        onPress={() => navigateTo('/wallet/coins')}
        accessibilityLabel="Open Reward Coins"
        contentStyle={styles.coinsCardInner}
      >
        <View style={styles.coinsLeft}>
          <View style={styles.coinsIconCircle}>
            <Coins size={22} color="#FBBF24" strokeWidth={2.2} />
          </View>
          <View>
            <Text style={styles.coinsTitle}>Reward Coins</Text>
            <Text style={styles.coinsSubtitle}>
              {formatAmount(coinBalance, 0)} coins · 100 coins = ₹1
            </Text>
          </View>
        </View>
        <View style={styles.coinsRight}>
          <Text style={styles.coinsValue}>{formatInr(coinInrValue)}</Text>
          <ArrowUpRight size={16} color="#94A3B8" strokeWidth={2} />
        </View>
      </GradientHeroCard>

      {/* Commission Summary (if available) */}
      {commission && totalCommissions > 0 ? (
        <Card style={styles.commissionCard}>
          <View style={styles.commissionRow}>
            <View>
              <Text style={styles.commissionEyebrow}>PACKAGE COMMISSIONS</Text>
              <Text style={styles.commissionValue}>
                {formatInr(totalCommissions)}
              </Text>
            </View>
            <Button
              title="View Ledger"
              variant="secondary"
              size="sm"
              onPress={() => navigateTo('/wallet/transactions')}
            />
          </View>
        </Card>
      ) : null}

      {/* Funds & Special Income */}
      <View style={styles.section}>
        <SectionHeader
          title="Funds & Special Income"
          subtitle="Withdrawals carry 10% admin charge + 2% TDS"
        />

        <Card padded={false} style={styles.listCard}>
          <View style={styles.groupHeader}>
            <Text style={styles.groupHeaderText}>Achievement Funds</Text>
            {!hasAnyFunds ? (
              <Badge label="₹0 Balance" tone="neutral" />
            ) : null}
          </View>
          {fundItems.map((item, idx) => (
            <ListRow
              key={item.key}
              title={item.label}
              value={formatInr(item.amount)}
              valueColor={
                item.amount > 0 ? colors.text.primary : colors.text.subtle
              }
              icon={<FundIcon type={item.key} />}
              iconBg={colors.brand.softBg}
              iconBorder={colors.brand.softBorder}
              divider={idx < fundItems.length - 1}
              showChevron={item.amount >= MIN_PAYOUT_INR}
              onPress={
                item.amount >= MIN_PAYOUT_INR
                  ? () =>
                      openWithdrawSheet({
                        kind: 'fund',
                        key: item.key,
                        label: item.label,
                        available: item.amount,
                      })
                  : undefined
              }
            />
          ))}
        </Card>

        <Card padded={false} style={styles.listCard}>
          <View style={styles.groupHeader}>
            <Text style={styles.groupHeaderText}>Special Income</Text>
            {!hasAnySpecial ? (
              <Badge label="₹0 Balance" tone="neutral" />
            ) : null}
          </View>
          {specialItems.map((item, idx) => (
            <ListRow
              key={item.key}
              title={item.label}
              value={formatInr(item.amount)}
              valueColor={
                item.amount > 0 ? colors.text.primary : colors.text.subtle
              }
              icon={<SpecialIcon type={item.key} />}
              iconBg={colors.info.bg}
              iconBorder={colors.info.border}
              divider={idx < specialItems.length - 1}
              showChevron={item.amount >= MIN_PAYOUT_INR}
              onPress={
                item.amount >= MIN_PAYOUT_INR
                  ? () =>
                      openWithdrawSheet({
                        kind: 'special_income',
                        key: item.key,
                        label: item.label,
                        available: item.amount,
                      })
                  : undefined
              }
            />
          ))}
        </Card>
      </View>

      {/* History & Statements */}
      <View style={styles.section}>
        <SectionHeader title="History & Statements" />
        <Card padded={false} style={styles.listCard}>
          <ListRow
            title="Transactions"
            subtitle="Smart Wallet ledger & package commissions"
            icon={<ReceiptText size={18} color={colors.slate[700]} strokeWidth={2} />}
            divider
            onPress={() => navigateTo('/wallet/transactions')}
          />
          <ListRow
            title="Payouts & History"
            subtitle="Request withdrawal & track payout status"
            icon={<Banknote size={18} color={colors.success.solid} strokeWidth={2} />}
            iconBg={colors.success.bg}
            iconBorder={colors.success.border}
            divider
            onPress={() => navigateTo('/wallet/payout')}
          />
          <ListRow
            title="TDS History"
            subtitle="2% tax deduction records & summary"
            icon={<FileSpreadsheet size={18} color={colors.info.solid} strokeWidth={2} />}
            iconBg={colors.info.bg}
            iconBorder={colors.info.border}
            divider
            onPress={() => navigateTo('/wallet/tds-history')}
          />
          <ListRow
            title="Reward Coins"
            subtitle="Activation bonus, history & coin withdrawals"
            icon={<Coins size={18} color={colors.pending.solid} strokeWidth={2} />}
            iconBg={colors.pending.bg}
            iconBorder={colors.pending.border}
            onPress={() => navigateTo('/wallet/coins')}
          />
        </Card>
      </View>

      {/* Fund / Special Income Withdrawal BottomSheet */}
      <BottomSheet
        visible={withdrawTarget !== null}
        onClose={closeWithdrawSheet}
        keyboardAvoiding
        title={
          isConfirmingWithdraw
            ? 'Confirm Withdrawal'
            : withdrawTarget
              ? `Withdraw ${withdrawTarget.label}`
              : 'Withdraw'
        }
        subtitle={
          withdrawTarget
            ? `Available: ${formatInr(withdrawTarget.available)}`
            : undefined
        }
        footer={
          isConfirmingWithdraw ? (
            <View style={styles.sheetFooterRow}>
              <Button
                title="Back"
                variant="secondary"
                disabled={withdrawMutation.isPending}
                onPress={() => setIsConfirmingWithdraw(false)}
                style={styles.flexBtn}
              />
              <Button
                title="Confirm Request"
                variant="primary"
                loading={withdrawMutation.isPending}
                disabled={withdrawMutation.isPending}
                onPress={handleConfirmWithdraw}
                style={styles.flexBtn}
              />
            </View>
          ) : (
            <Button
              title="Review Breakdown"
              variant="primary"
              fullWidth
              onPress={handleReviewWithdraw}
            />
          )
        }
      >
        {!isConfirmingWithdraw ? (
          <View style={styles.sheetForm}>
            <Input
              label="Withdrawal Amount (₹)"
              placeholder={`Min ₹${MIN_PAYOUT_INR}`}
              keyboardType="decimal-pad"
              value={withdrawAmountText}
              onChangeText={(text) => {
                setWithdrawAmountText(text);
                if (withdrawError) setWithdrawError('');
              }}
              error={withdrawError || undefined}
              helperText={`Minimum ₹${MIN_PAYOUT_INR} · Max ${formatInr(withdrawTarget?.available ?? 0)}`}
            />
            <Input
              label="Notes (Optional)"
              placeholder="Any reference note for admin"
              value={withdrawNote}
              onChangeText={setWithdrawNote}
              maxLength={200}
            />
            {parsedWithdrawAmount >= MIN_PAYOUT_INR ? (
              <Card variant="inset" style={styles.previewBox}>
                <Text style={styles.previewHeading}>Estimated Breakdown</Text>
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>Gross Amount</Text>
                  <Text style={styles.breakdownValue}>
                    {formatInr(withdrawPreview.grossAmount)}
                  </Text>
                </View>
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>Admin Charge (10%)</Text>
                  <Text style={[styles.breakdownValue, styles.dangerText]}>
                    -{formatInr(withdrawPreview.adminCharge)}
                  </Text>
                </View>
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>TDS (2%)</Text>
                  <Text style={[styles.breakdownValue, styles.dangerText]}>
                    -{formatInr(withdrawPreview.tds)}
                  </Text>
                </View>
                <View style={styles.breakdownDivider} />
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownTotalLabel}>Net You Receive (88%)</Text>
                  <Text style={styles.breakdownTotalValue}>
                    {formatInr(withdrawPreview.netAmount)}
                  </Text>
                </View>
              </Card>
            ) : null}
          </View>
        ) : (
          <View style={styles.sheetForm}>
            <Card variant="inset" style={styles.previewBox}>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Source</Text>
                <Text style={styles.breakdownValue}>{withdrawTarget?.label}</Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Gross Amount</Text>
                <Text style={styles.breakdownValue}>
                  {formatInr(withdrawPreview.grossAmount)}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Admin Charge (10%)</Text>
                <Text style={[styles.breakdownValue, styles.dangerText]}>
                  -{formatInr(withdrawPreview.adminCharge)}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>TDS (2%)</Text>
                <Text style={[styles.breakdownValue, styles.dangerText]}>
                  -{formatInr(withdrawPreview.tds)}
                </Text>
              </View>
              <View style={styles.breakdownDivider} />
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownTotalLabel}>Net Payout (88%)</Text>
                <Text style={styles.breakdownTotalValue}>
                  {formatInr(withdrawPreview.netAmount)}
                </Text>
              </View>
            </Card>
            <Text style={styles.sheetDisclaimer}>
              Balance is deducted only after admin approves your withdrawal request.
              Final charges are verified by the server.
            </Text>
            {withdrawError ? (
              <Text style={styles.inlineError}>{withdrawError}</Text>
            ) : null}
          </View>
        )}
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  pressedOpacity: {
    opacity: 0.78,
  },
  recoveryBanner: {
    backgroundColor: colors.pending.bg,
    borderColor: colors.pending.border,
    gap: spacing.md,
  },
  recoveryRow: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
  },
  recoveryIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.pending.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recoveryTextCol: {
    flex: 1,
    gap: 2,
  },
  recoveryTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.warning.text,
  },
  recoveryDesc: {
    ...typography.caption,
    color: colors.pending.text,
  },
  recoveryMeta: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.warning.text,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  recoveryButton: {
    alignSelf: 'flex-start',
    backgroundColor: colors.white,
  },
  resolvedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.success.bg,
    borderColor: colors.success.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  resolvedText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.success.text,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  heroBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  heroGlassPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  heroGlassText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.white,
  },
  heroLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  heroBalance: {
    fontFamily: fonts.bold,
    fontSize: 34,
    lineHeight: 40,
    color: colors.white,
    letterSpacing: -0.6,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  smartStrip: {
    marginTop: spacing.lg,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  smartStripText: {
    flex: 1,
  },
  smartLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.82)',
  },
  smartValue: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.white,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  smartTopUpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.white,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm - 1,
    ...shadows.subtle,
  },
  smartTopUpText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brand.solid,
  },
  actionsCard: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-start',
  },
  actionItem: {
    alignItems: 'center',
    gap: spacing.sm,
    minWidth: 68,
  },
  actionCircle: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.text.primary,
  },
  section: {
    gap: spacing.md,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  metricCard: {
    flex: 1,
    gap: spacing.xs + 2,
  },
  metricIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  metricLabel: {
    ...typography.caption,
    color: colors.text.muted,
  },
  metricValue: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  withdrawableStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
  },
  withdrawableLeft: {
    gap: 2,
  },
  withdrawableLabel: {
    ...typography.caption,
    color: colors.text.secondary,
  },
  withdrawableValue: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  coinsCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
  },
  coinsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  coinsIconCircle: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: 'rgba(251, 191, 36, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinsTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
    color: colors.white,
  },
  coinsSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#CBD5E1',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  coinsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  coinsValue: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: '#FBBF24',
    fontVariant: ['tabular-nums'],
  },
  commissionCard: {
    paddingVertical: spacing.md,
  },
  commissionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  commissionEyebrow: {
    fontFamily: fonts.semiBold,
    fontSize: 10,
    letterSpacing: 0.7,
    color: colors.brand.solid,
  },
  commissionValue: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.text.primary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  listCard: {
    overflow: 'hidden',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.slate[100],
  },
  groupHeaderText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: colors.text.muted,
  },
  sheetForm: {
    gap: spacing.md,
  },
  sheetFooterRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  flexBtn: {
    flex: 1,
  },
  previewBox: {
    gap: spacing.sm,
  },
  previewHeading: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text.primary,
    marginBottom: spacing.xxs,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  breakdownLabel: {
    ...typography.label,
    color: colors.text.secondary,
  },
  breakdownValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  dangerText: {
    color: colors.danger.text,
  },
  breakdownDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderStrong,
    marginVertical: spacing.xs,
  },
  breakdownTotalLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
  },
  breakdownTotalValue: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.success.text,
    fontVariant: ['tabular-nums'],
  },
  sheetDisclaimer: {
    ...typography.caption,
    color: colors.text.muted,
  },
  inlineError: {
    ...typography.caption,
    color: colors.danger.text,
  },
});
