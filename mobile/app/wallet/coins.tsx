import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Coins,
  Gift,
} from 'lucide-react-native';

import {
  Badge,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorState,
  GradientHeroCard,
  Input,
  Screen,
  SectionHeader,
  SkeletonList,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  COINS_PER_RUPEE,
  MAX_COIN_WITHDRAWAL,
  MIN_COIN_WITHDRAWAL,
  claimCoinActivationBonus,
  formatDateTime,
  formatInr,
  getCoinBalance,
  getCoinTransactions,
  withdrawCoins,
  type CoinTransaction,
} from '@/services/walletApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  spacing,
  statusTone,
  typography,
} from '@/theme/tokens';
import { formatAmount } from '@/utils/format';
import { notifyError, notifySuccess, tapLight, tapMedium } from '@/utils/haptics';

const QUICK_COIN_PRESETS = [20000, 50000, 100000] as const;

const TYPE_FILTERS: readonly { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'activation_bonus', label: 'Bonus' },
  { value: 'withdrawal', label: 'Withdrawals' },
  { value: 'view', label: 'Tasks' },
];

function formatCoinTxnLabel(txn: CoinTransaction): string {
  if (txn.description) return txn.description;
  return (txn.type || 'coin_txn')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function CoinsScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const queryClient = useQueryClient();

  const [coinsInput, setCoinsInput] = useState('');
  const [formError, setFormError] = useState('');
  const [bannerMsg, setBannerMsg] = useState<{
    tone: 'success' | 'danger';
    text: string;
  } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);
  const [accum, setAccum] = useState<CoinTransaction[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const bonusInFlightRef = useRef(false);
  const withdrawInFlightRef = useRef(false);

  const balanceQuery = useQuery({
    queryKey: queryKeys.coins.balance,
    queryFn: getCoinBalance,
  });

  const txnQuery = useQuery({
    queryKey: queryKeys.coins.transactions({ page, limit: 50, type: typeFilter }),
    queryFn: () =>
      getCoinTransactions({ page, limit: 50, type: typeFilter || undefined }),
  });

  const coinData = balanceQuery.data?.data;
  const coinBalance = coinData?.balance ?? 0;
  const totalEarned = coinData?.totalEarned ?? 0;
  const totalWithdrawn = coinData?.totalWithdrawn ?? 0;
  const bonusGranted = coinData?.activationBonusGranted ?? true;

  const isActiveUser = (user?.status || '').toLowerCase() === 'active';

  const parsedCoins = useMemo(() => {
    const digits = coinsInput.replace(/\D/g, '');
    if (!digits) return 0;
    const num = parseInt(digits, 10);
    return Number.isFinite(num) ? num : 0;
  }, [coinsInput]);

  const inrEquivalent = parsedCoins / COINS_PER_RUPEE;

  const bonusMutation = useMutation({
    retry: 0,
    mutationFn: claimCoinActivationBonus,
    onSuccess: (res) => {
      void notifySuccess();
      setBannerMsg({
        tone: 'success',
        text: res.message || 'Activation bonus of 1,000 coins credited!',
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.coins.all });
    },
    onError: (err) => {
      void notifyError();
      setBannerMsg({
        tone: 'danger',
        text: extractApiError(err, 'Could not claim activation bonus.').message,
      });
    },
    onSettled: () => {
      bonusInFlightRef.current = false;
    },
  });

  const withdrawMutation = useMutation({
    retry: 0,
    mutationFn: withdrawCoins,
    onSuccess: (res) => {
      void notifySuccess();
      setConfirmOpen(false);
      setCoinsInput('');
      setFormError('');
      setBannerMsg({
        tone: 'success',
        text:
          res.message ||
          'Coin withdrawal request submitted. Processed within 24–48 hours.',
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.coins.all });
    },
    onError: (err) => {
      void notifyError();
      setFormError(
        extractApiError(err, 'Could not submit coin withdrawal request.').message,
      );
    },
    onSettled: () => {
      withdrawInFlightRef.current = false;
    },
  });

  const handleClaimBonus = (): void => {
    if (bonusInFlightRef.current || bonusMutation.isPending) return;
    bonusInFlightRef.current = true;
    setBannerMsg(null);
    void tapMedium();
    bonusMutation.mutate();
  };

  const handleReviewWithdrawal = (): void => {
    setFormError('');
    setBannerMsg(null);
    if (!isActiveUser) {
      setFormError('Your account must be active to request coin withdrawals.');
      return;
    }
    if (parsedCoins < MIN_COIN_WITHDRAWAL) {
      setFormError(
        `Minimum withdrawal is ${formatAmount(MIN_COIN_WITHDRAWAL)} coins (${formatInr(MIN_COIN_WITHDRAWAL / COINS_PER_RUPEE)}).`,
      );
      return;
    }
    if (parsedCoins > MAX_COIN_WITHDRAWAL) {
      setFormError(
        `Maximum withdrawal is ${formatAmount(MAX_COIN_WITHDRAWAL)} coins (${formatInr(MAX_COIN_WITHDRAWAL / COINS_PER_RUPEE)}) per day.`,
      );
      return;
    }
    if (parsedCoins > coinBalance) {
      setFormError(
        `Insufficient balance (${formatAmount(coinBalance)} coins available).`,
      );
      return;
    }
    void tapLight();
    setConfirmOpen(true);
  };

  const handleConfirmWithdraw = (): void => {
    if (withdrawInFlightRef.current || withdrawMutation.isPending) return;
    withdrawInFlightRef.current = true;
    void tapMedium();
    withdrawMutation.mutate(parsedCoins);
  };

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setPage(1);
    setAccum([]);
    try {
      await Promise.allSettled([balanceQuery.refetch(), txnQuery.refetch()]);
    } finally {
      setRefreshing(false);
    }
  }, [balanceQuery, txnQuery]);

  const currentItems = txnQuery.data?.data?.transactions ?? [];
  const rows = page === 1 ? currentItems : [...accum, ...currentItems];
  const pagination = txnQuery.data?.data?.pagination;
  const hasMore = Boolean(pagination && page < pagination.totalPages);

  return (
    <Screen
      scroll
      edges={['bottom']}
      keyboardAvoiding
      offline={isOffline}
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
      contentContainerStyle={styles.container}
    >
      <Stack.Screen options={{ title: 'Reward Coins' }} />

      {/* Hero Coins Balance */}
      <GradientHeroCard variant="dark" rounded="xl">
        <View style={styles.heroTopRow}>
          <View style={styles.coinIconWrap}>
            <Coins size={22} color="#FBBF24" strokeWidth={2.2} />
          </View>
          <View style={styles.ratePill}>
            <Text style={styles.rateText}>100 Coins = ₹1</Text>
          </View>
        </View>
        <Text style={styles.heroLabel}>Available Coin Balance</Text>
        <Text style={styles.heroCoins}>
          {formatAmount(coinBalance)}{' '}
          <Text style={styles.heroCoinsUnit}>coins</Text>
        </Text>
        <Text style={styles.heroInr}>
          ≈ {formatInr(coinBalance / COINS_PER_RUPEE)} value
        </Text>

        <View style={styles.heroStatsRow}>
          <View style={styles.heroStatItem}>
            <Text style={styles.heroStatLabel}>Total Earned</Text>
            <Text style={styles.heroStatValue}>{formatAmount(totalEarned)}</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatItem}>
            <Text style={styles.heroStatLabel}>Total Withdrawn</Text>
            <Text style={styles.heroStatValue}>
              {formatAmount(totalWithdrawn)}
            </Text>
          </View>
        </View>
      </GradientHeroCard>

      {bannerMsg ? (
        <View
          style={[
            styles.banner,
            bannerMsg.tone === 'success'
              ? styles.bannerSuccess
              : styles.bannerDanger,
          ]}
        >
          {bannerMsg.tone === 'success' ? (
            <CheckCircle2 size={18} color={colors.success.text} strokeWidth={2.2} />
          ) : (
            <AlertTriangle size={18} color={colors.danger.text} strokeWidth={2.2} />
          )}
          <Text
            style={[
              styles.bannerText,
              {
                color:
                  bannerMsg.tone === 'success'
                    ? colors.success.text
                    : colors.danger.text,
              },
            ]}
          >
            {bannerMsg.text}
          </Text>
        </View>
      ) : null}

      {/* Activation Bonus Card */}
      {balanceQuery.data && !bonusGranted ? (
        <Card variant="accent" style={styles.bonusCard}>
          <View style={styles.bonusRow}>
            <View style={styles.bonusIcon}>
              <Gift size={22} color={colors.brand.solid} strokeWidth={2.2} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.bonusTitle}>Claim 1,000 Bonus Coins</Text>
              <Text style={styles.bonusDesc}>
                Your one-time account activation reward (worth ₹10) is ready.
              </Text>
            </View>
          </View>
          <Button
            title={bonusMutation.isPending ? 'Claiming…' : 'Claim Bonus'}
            variant="primary"
            fullWidth
            loading={bonusMutation.isPending}
            disabled={bonusMutation.isPending || isOffline}
            onPress={handleClaimBonus}
          />
        </Card>
      ) : null}

      {/* Withdraw Coins Card */}
      <Card style={styles.card}>
        <SectionHeader
          title="Withdraw Coins"
          subtitle="Min 20,000 (₹200) · Max 1,00,000 (₹1,000) per day"
        />

        {!isActiveUser ? (
          <View style={styles.warningBox}>
            <AlertTriangle
              size={16}
              color={colors.warning.text}
              strokeWidth={2.2}
            />
            <Text style={styles.warningText}>
              Your account must be active to request coin withdrawals.
            </Text>
          </View>
        ) : null}

        <Input
          label="Coins to Withdraw"
          placeholder="e.g. 20000"
          keyboardType="number-pad"
          value={coinsInput}
          onChangeText={(text) => {
            setCoinsInput(text.replace(/\D/g, ''));
            if (formError) setFormError('');
          }}
          error={formError || undefined}
          helperText={
            parsedCoins > 0
              ? `Equivalent value: ${formatInr(inrEquivalent)}`
              : 'Enter whole coins (100 coins = ₹1)'
          }
        />

        <View style={styles.chipRow}>
          {QUICK_COIN_PRESETS.map((preset) => {
            const active = parsedCoins === preset;
            return (
              <Pressable
                key={preset}
                onPress={() => {
                  void tapLight();
                  setCoinsInput(String(preset));
                  setFormError('');
                }}
                style={({ pressed }) => [
                  styles.presetChip,
                  active && styles.presetChipActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.presetChipText,
                    active && styles.presetChipTextActive,
                  ]}
                >
                  {formatAmount(preset)} ({formatInr(preset / COINS_PER_RUPEE)})
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Button
          title={
            parsedCoins >= MIN_COIN_WITHDRAWAL
              ? `Withdraw ${formatInr(inrEquivalent)}`
              : 'Review Coin Withdrawal'
          }
          variant="primary"
          fullWidth
          disabled={withdrawMutation.isPending || isOffline || !isActiveUser}
          onPress={handleReviewWithdrawal}
        />
      </Card>

      {/* Coin Transactions */}
      <View style={styles.section}>
        <SectionHeader title="Coin Transactions" />

        <View style={styles.chipRow}>
          {TYPE_FILTERS.map((f) => {
            const active = typeFilter === f.value;
            return (
              <Pressable
                key={f.value || 'all'}
                onPress={() => {
                  void tapLight();
                  setTypeFilter(f.value);
                  setPage(1);
                  setAccum([]);
                }}
                style={({ pressed }) => [
                  styles.filterChip,
                  active && styles.filterChipActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive,
                  ]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {txnQuery.isLoading && page === 1 ? (
          <SkeletonList count={4} />
        ) : txnQuery.isError && rows.length === 0 ? (
          <ErrorState
            title="Could not load coin history"
            message={extractApiError(txnQuery.error).message}
            onRetry={() => void handleRefresh()}
          />
        ) : rows.length === 0 ? (
          <Card>
            <EmptyState
              title="No coin transactions yet"
              description="Task rewards, activation bonuses, and withdrawals will show up here."
            />
          </Card>
        ) : (
          <Card padded={false} style={styles.listCard}>
            {rows.map((txn, idx) => {
              const amount = Number(txn.amount || 0);
              const isDebit = amount < 0 || txn.type === 'withdrawal';
              const normalizedStatus =
                txn.type === 'withdrawal' && txn.metadata?.status
                  ? String(txn.metadata.status)
                  : txn.status;
              return (
                <View
                  key={txn._id || `${txn.reference || 'coin'}-${idx}`}
                  style={[
                    styles.row,
                    idx < rows.length - 1 && styles.rowDivider,
                  ]}
                >
                  <View
                    style={[
                      styles.iconCircle,
                      {
                        backgroundColor: isDebit
                          ? colors.danger.bg
                          : colors.success.bg,
                      },
                    ]}
                  >
                    {isDebit ? (
                      <ArrowUpRight
                        size={17}
                        color={colors.danger.solid}
                        strokeWidth={2.2}
                      />
                    ) : (
                      <ArrowDownLeft
                        size={17}
                        color={colors.success.solid}
                        strokeWidth={2.2}
                      />
                    )}
                  </View>
                  <View style={styles.rowBody}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {formatCoinTxnLabel(txn)}
                    </Text>
                    <Text style={styles.rowSub}>
                      {formatDateTime(txn.createdAt)}
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <Text
                      style={[
                        styles.rowAmount,
                        isDebit ? styles.debitText : styles.creditText,
                      ]}
                    >
                      {isDebit ? '-' : '+'}
                      {formatAmount(Math.abs(amount))}
                    </Text>
                    {normalizedStatus ? (
                      <Badge
                        label={normalizedStatus}
                        tone={statusTone(normalizedStatus)}
                      />
                    ) : null}
                  </View>
                </View>
              );
            })}
          </Card>
        )}

        {hasMore ? (
          <Button
            title={txnQuery.isFetching ? 'Loading…' : 'Load More'}
            variant="outline"
            loading={txnQuery.isFetching}
            disabled={txnQuery.isFetching}
            onPress={() => {
              void tapLight();
              setAccum(rows);
              setPage((p) => p + 1);
            }}
          />
        ) : null}
      </View>

      {/* Withdrawal Confirmation Sheet */}
      <BottomSheet
        visible={confirmOpen}
        onClose={() => {
          if (!withdrawMutation.isPending) setConfirmOpen(false);
        }}
        title="Confirm Coin Withdrawal"
        subtitle="Processed within 24–48 hours"
        footer={
          <View style={styles.footerRow}>
            <Button
              title="Cancel"
              variant="secondary"
              disabled={withdrawMutation.isPending}
              onPress={() => setConfirmOpen(false)}
              style={styles.flex}
            />
            <Button
              title="Confirm Request"
              variant="primary"
              loading={withdrawMutation.isPending}
              disabled={withdrawMutation.isPending}
              onPress={handleConfirmWithdraw}
              style={styles.flex}
            />
          </View>
        }
      >
        <Card variant="inset" style={styles.summaryBox}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Coins</Text>
            <Text style={styles.summaryValue}>
              {formatAmount(parsedCoins)} coins
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Rupee Value</Text>
            <Text style={[styles.summaryValue, styles.highlightValue]}>
              {formatInr(inrEquivalent)}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Remaining Coins</Text>
            <Text style={styles.summaryValue}>
              {formatAmount(Math.max(0, coinBalance - parsedCoins))}
            </Text>
          </View>
        </Card>
        <Text style={styles.sheetNote}>
          Only one pending coin withdrawal is allowed at a time. Final balance
          and eligibility are verified by the server.
        </Text>
        {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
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
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.78,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  coinIconWrap: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: 'rgba(251, 191, 36, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratePill: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  rateText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.white,
  },
  heroLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#CBD5E1',
  },
  heroCoins: {
    fontFamily: fonts.bold,
    fontSize: 32,
    color: '#FBBF24',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  heroCoinsUnit: {
    fontFamily: fonts.medium,
    fontSize: 16,
    color: '#CBD5E1',
  },
  heroInr: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.white,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  heroStatsRow: {
    flexDirection: 'row',
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.14)',
  },
  heroStatItem: {
    flex: 1,
    gap: 2,
  },
  heroStatDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.14)',
    marginHorizontal: spacing.md,
  },
  heroStatLabel: {
    ...typography.caption,
    color: '#94A3B8',
  },
  heroStatValue: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  bannerSuccess: {
    backgroundColor: colors.success.bg,
    borderColor: colors.success.border,
  },
  bannerDanger: {
    backgroundColor: colors.danger.bg,
    borderColor: colors.danger.border,
  },
  bannerText: {
    flex: 1,
    ...typography.caption,
    fontFamily: fonts.medium,
  },
  bonusCard: {
    gap: spacing.md,
  },
  bonusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  bonusIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bonusTitle: {
    ...typography.subheading,
    color: colors.brand.softText,
  },
  bonusDesc: {
    ...typography.caption,
    color: colors.text.secondary,
    marginTop: 2,
  },
  card: {
    gap: spacing.md,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.warning.bg,
    borderColor: colors.warning.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  warningText: {
    flex: 1,
    ...typography.caption,
    color: colors.warning.text,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  presetChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.slate[100],
    borderWidth: 1,
    borderColor: colors.border,
  },
  presetChipActive: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.solid,
  },
  presetChipText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.slate[700],
    fontVariant: ['tabular-nums'],
  },
  presetChipTextActive: {
    color: colors.brand.solid,
  },
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm - 1,
    borderRadius: radius.full,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.brand.solid,
    borderColor: colors.brand.solid,
  },
  filterChipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text.secondary,
  },
  filterChipTextActive: {
    color: colors.white,
    fontFamily: fonts.semiBold,
  },
  section: {
    gap: spacing.md,
  },
  listCard: {
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.text.primary,
  },
  rowSub: {
    ...typography.caption,
    color: colors.text.muted,
  },
  rowRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  rowAmount: {
    fontFamily: fonts.bold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  creditText: {
    color: colors.success.text,
  },
  debitText: {
    color: colors.danger.text,
  },
  footerRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  summaryBox: {
    gap: spacing.sm,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  summaryLabel: {
    ...typography.label,
    color: colors.text.secondary,
  },
  summaryValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  highlightValue: {
    color: colors.success.text,
    fontFamily: fonts.bold,
  },
  sheetNote: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: spacing.md,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger.text,
    marginTop: spacing.sm,
  },
});
