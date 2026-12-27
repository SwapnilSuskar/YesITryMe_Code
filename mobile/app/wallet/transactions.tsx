import React, { useCallback, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCcw,
  Repeat,
  Smartphone,
} from 'lucide-react-native';

import {
  Badge,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  SegmentedTabs,
  SkeletonList,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  formatDateTime,
  formatInr,
  getCommissionSummary,
  getCommissionTransactions,
  getSmartWalletTransactions,
  type CommissionTransaction,
  type SmartWalletFilterType,
  type SmartWalletTransaction,
} from '@/services/walletApi';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  spacing,
  statusTone,
  typography,
} from '@/theme/tokens';
import { tapLight } from '@/utils/haptics';

type LedgerTab = 'smart' | 'commissions';

const SMART_FILTERS: readonly { value: SmartWalletFilterType; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'topups', label: 'Top-Ups' },
  { value: 'payments', label: 'Payments' },
  { value: 'refunds', label: 'Refunds' },
];

const PAGE_LIMIT = 20;

function isCreditSmartTxn(type: string, amount: number): boolean {
  if (
    type === 'topup' ||
    type === 'recharge_refund' ||
    type === 'transfer_in'
  ) {
    return true;
  }
  if (type === 'recharge_payment' || type === 'transfer_out') {
    return false;
  }
  return amount >= 0;
}

function SmartTxnIcon({ type }: { type: string }): React.ReactElement {
  switch (type) {
    case 'topup':
      return <ArrowDownLeft size={18} color={colors.success.solid} strokeWidth={2.2} />;
    case 'recharge_refund':
      return <RefreshCcw size={17} color={colors.info.solid} strokeWidth={2.2} />;
    case 'recharge_payment':
      return <Smartphone size={17} color={colors.brand.solid} strokeWidth={2.2} />;
    case 'transfer_in':
      return <ArrowDownLeft size={18} color={colors.success.solid} strokeWidth={2.2} />;
    case 'transfer_out':
      return <ArrowUpRight size={18} color={colors.danger.solid} strokeWidth={2.2} />;
    default:
      return <Repeat size={17} color={colors.slate[600]} strokeWidth={2.2} />;
  }
}

function txnIconBg(type: string): string {
  switch (type) {
    case 'topup':
    case 'transfer_in':
      return colors.success.bg;
    case 'recharge_refund':
      return colors.info.bg;
    case 'transfer_out':
      return colors.danger.bg;
    case 'recharge_payment':
      return colors.brand.softBg;
    default:
      return colors.slate[100];
  }
}

function formatTxnTypeLabel(type?: string): string {
  return (type || 'transaction')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function TransactionsScreen(): React.ReactElement {
  const isOffline = useNetworkStore((state) => state.isOffline);

  const [tab, setTab] = useState<LedgerTab>('smart');
  const [filter, setFilter] = useState<SmartWalletFilterType>('all');

  const [smartPage, setSmartPage] = useState(1);
  const [smartAccum, setSmartAccum] = useState<SmartWalletTransaction[]>([]);

  const [commPage, setCommPage] = useState(1);
  const [commAccum, setCommAccum] = useState<CommissionTransaction[]>([]);

  const [selectedSmart, setSelectedSmart] = useState<SmartWalletTransaction | null>(
    null,
  );
  const [selectedComm, setSelectedComm] = useState<CommissionTransaction | null>(
    null,
  );
  const [refreshing, setRefreshing] = useState(false);

  const smartQuery = useQuery({
    queryKey: queryKeys.wallet.rechargeTransactions({
      page: smartPage,
      limit: PAGE_LIMIT,
      type: filter,
    }),
    queryFn: () =>
      getSmartWalletTransactions({ page: smartPage, limit: PAGE_LIMIT, type: filter }),
    enabled: tab === 'smart',
  });

  const commSummaryQuery = useQuery({
    queryKey: queryKeys.dashboard.packageSummary,
    queryFn: getCommissionSummary,
    enabled: tab === 'commissions',
  });

  const commQuery = useQuery({
    queryKey: queryKeys.team.packageCommissions({
      page: commPage,
      limit: PAGE_LIMIT,
    }),
    queryFn: () =>
      getCommissionTransactions({ page: commPage, limit: PAGE_LIMIT }),
    enabled: tab === 'commissions',
  });

  const smartItems = smartQuery.data?.transactions ?? [];
  const smartRows = smartPage === 1 ? smartItems : [...smartAccum, ...smartItems];
  const smartHasMore = Boolean(
    smartQuery.data && smartPage < smartQuery.data.totalPages,
  );

  const commItems = commQuery.data?.data?.transactions ?? [];
  const commRows = commPage === 1 ? commItems : [...commAccum, ...commItems];
  const commPagination = commQuery.data?.data?.pagination;
  const commHasMore = Boolean(
    commPagination && commPage < commPagination.totalPages,
  );

  const handleFilterChange = (next: SmartWalletFilterType): void => {
    if (next === filter) return;
    void tapLight();
    setFilter(next);
    setSmartPage(1);
    setSmartAccum([]);
  };

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (tab === 'smart') {
        setSmartPage(1);
        setSmartAccum([]);
        await smartQuery.refetch();
      } else {
        setCommPage(1);
        setCommAccum([]);
        await Promise.allSettled([
          commSummaryQuery.refetch(),
          commQuery.refetch(),
        ]);
      }
    } finally {
      setRefreshing(false);
    }
  }, [commQuery, commSummaryQuery, smartQuery, tab]);

  const summaryTotalEarned = Number(
    commSummaryQuery.data?.data?.totalCommissions ??
      commSummaryQuery.data?.data?.totalEarned ??
      0,
  );
  const summaryActive = Number(commSummaryQuery.data?.data?.activeIncome ?? 0);
  const summaryPassive = Number(commSummaryQuery.data?.data?.passiveIncome ?? 0);

  return (
    <Screen
      scroll
      edges={['bottom']}
      offline={isOffline}
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
      contentContainerStyle={styles.container}
    >
      <Stack.Screen options={{ title: 'Transactions' }} />

      <SegmentedTabs
        value={tab}
        onChange={(next) => {
          void tapLight();
          setTab(next);
        }}
        options={[
          { value: 'smart', label: 'Smart Wallet' },
          { value: 'commissions', label: 'Commissions' },
        ]}
      />

      {tab === 'smart' ? (
        <>
          {/* Summary Strip */}
          {smartQuery.data ? (
            <View style={styles.summaryRow}>
              <Card style={styles.miniStat}>
                <Text style={styles.miniLabel}>Added</Text>
                <Text style={[styles.miniValue, { color: colors.success.text }]}>
                  {formatInr(smartQuery.data.totalAdded)}
                </Text>
              </Card>
              <Card style={styles.miniStat}>
                <Text style={styles.miniLabel}>Spent</Text>
                <Text style={[styles.miniValue, { color: colors.text.primary }]}>
                  {formatInr(smartQuery.data.totalSpent)}
                </Text>
              </Card>
              <Card style={styles.miniStat}>
                <Text style={styles.miniLabel}>Refunded</Text>
                <Text style={[styles.miniValue, { color: colors.info.text }]}>
                  {formatInr(smartQuery.data.totalRefunded)}
                </Text>
              </Card>
            </View>
          ) : null}

          {/* Filter Chips */}
          <View style={styles.chipRow}>
            {SMART_FILTERS.map((f) => {
              const active = filter === f.value;
              return (
                <Pressable
                  key={f.value}
                  onPress={() => handleFilterChange(f.value)}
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

          {smartQuery.isLoading && smartPage === 1 ? (
            <SkeletonList count={5} />
          ) : smartQuery.isError && smartRows.length === 0 ? (
            <ErrorState
              title="Could not load transactions"
              message={extractApiError(smartQuery.error).message}
              onRetry={() => void handleRefresh()}
            />
          ) : smartRows.length === 0 ? (
            <Card>
              <EmptyState
                title="No transactions found"
                description="Your Smart Wallet top-ups, recharges, transfers, and refunds will appear here."
              />
            </Card>
          ) : (
            <Card padded={false} style={styles.listCard}>
              {smartRows.map((txn, idx) => {
                const credit = isCreditSmartTxn(txn.type, txn.amount);
                const absAmt = Math.abs(Number(txn.amount || 0));
                return (
                  <Pressable
                    key={txn._id || `${txn.reference || 'txn'}-${idx}`}
                    onPress={() => {
                      void tapLight();
                      setSelectedSmart(txn);
                    }}
                    style={({ pressed }) => [
                      styles.row,
                      idx < smartRows.length - 1 && styles.rowDivider,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.iconCircle,
                        { backgroundColor: txnIconBg(txn.type) },
                      ]}
                    >
                      <SmartTxnIcon type={txn.type} />
                    </View>
                    <View style={styles.rowBody}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {txn.description || formatTxnTypeLabel(txn.type)}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {formatDateTime(txn.createdAt)}
                      </Text>
                    </View>
                    <View style={styles.rowRight}>
                      <Text
                        style={[
                          styles.rowAmount,
                          credit ? styles.creditText : styles.debitText,
                        ]}
                      >
                        {credit ? '+' : '-'}
                        {formatInr(absAmt)}
                      </Text>
                      <Badge
                        label={txn.status}
                        tone={statusTone(txn.status)}
                      />
                    </View>
                  </Pressable>
                );
              })}
            </Card>
          )}

          {smartHasMore ? (
            <Button
              title={smartQuery.isFetching ? 'Loading…' : 'Load More'}
              variant="outline"
              loading={smartQuery.isFetching}
              disabled={smartQuery.isFetching}
              onPress={() => {
                void tapLight();
                setSmartAccum(smartRows);
                setSmartPage((p) => p + 1);
              }}
            />
          ) : null}
        </>
      ) : (
        <>
          {/* Commission Summary Strip */}
          {commSummaryQuery.data?.data ? (
            <View style={styles.summaryRow}>
              <Card style={styles.miniStat}>
                <Text style={styles.miniLabel}>Earned</Text>
                <Text style={[styles.miniValue, { color: colors.brand.solid }]}>
                  {formatInr(summaryTotalEarned)}
                </Text>
              </Card>
              <Card style={styles.miniStat}>
                <Text style={styles.miniLabel}>Active</Text>
                <Text style={[styles.miniValue, { color: colors.success.text }]}>
                  {formatInr(summaryActive)}
                </Text>
              </Card>
              <Card style={styles.miniStat}>
                <Text style={styles.miniLabel}>Passive</Text>
                <Text style={[styles.miniValue, { color: colors.info.text }]}>
                  {formatInr(summaryPassive)}
                </Text>
              </Card>
            </View>
          ) : null}

          {commQuery.isLoading && commPage === 1 ? (
            <SkeletonList count={5} />
          ) : commQuery.isError && commRows.length === 0 ? (
            <ErrorState
              title="Could not load commission ledger"
              message={extractApiError(commQuery.error).message}
              onRetry={() => void handleRefresh()}
            />
          ) : commRows.length === 0 ? (
            <Card>
              <EmptyState
                title="No commission transactions yet"
                description="Referral commissions, bonuses, and main wallet payouts will appear here."
              />
            </Card>
          ) : (
            <Card padded={false} style={styles.listCard}>
              {commRows.map((txn, idx) => {
                const amount = Number(txn.amount || 0);
                const isDebit =
                  amount < 0 || (txn.type || '').toLowerCase().includes('payout');
                return (
                  <Pressable
                    key={txn._id || `${txn.reference || 'comm'}-${idx}`}
                    onPress={() => {
                      void tapLight();
                      setSelectedComm(txn);
                    }}
                    style={({ pressed }) => [
                      styles.row,
                      idx < commRows.length - 1 && styles.rowDivider,
                      pressed && styles.rowPressed,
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
                          size={18}
                          color={colors.danger.solid}
                          strokeWidth={2.2}
                        />
                      ) : (
                        <ArrowDownLeft
                          size={18}
                          color={colors.success.solid}
                          strokeWidth={2.2}
                        />
                      )}
                    </View>
                    <View style={styles.rowBody}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {txn.description || formatTxnTypeLabel(txn.type)}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {formatDateTime(txn.createdAt)}
                        {txn.level ? ` · L${txn.level}` : ''}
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
                        {formatInr(Math.abs(amount))}
                      </Text>
                      {txn.status ? (
                        <Badge
                          label={txn.status}
                          tone={statusTone(txn.status)}
                        />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </Card>
          )}

          {commHasMore ? (
            <Button
              title={commQuery.isFetching ? 'Loading…' : 'Load More'}
              variant="outline"
              loading={commQuery.isFetching}
              disabled={commQuery.isFetching}
              onPress={() => {
                void tapLight();
                setCommAccum(commRows);
                setCommPage((p) => p + 1);
              }}
            />
          ) : null}
        </>
      )}

      {/* Smart Wallet Transaction Detail Sheet */}
      <BottomSheet
        visible={selectedSmart !== null}
        onClose={() => setSelectedSmart(null)}
        title="Transaction Details"
        subtitle={
          selectedSmart ? formatDateTime(selectedSmart.createdAt) : undefined
        }
      >
        {selectedSmart ? (
          <Card variant="inset" style={styles.detailBox}>
            {[
              ['Type', formatTxnTypeLabel(selectedSmart.type)],
              ['Amount', formatInr(Math.abs(Number(selectedSmart.amount || 0)))],
              ['Status', selectedSmart.status],
              ['Description', selectedSmart.description || '—'],
              ...(selectedSmart.reference
                ? [['Reference', selectedSmart.reference]]
                : []),
              ...(selectedSmart.counterpartyName
                ? [['Counterparty', selectedSmart.counterpartyName]]
                : []),
              ...(selectedSmart.counterpartyMobile
                ? [['Mobile', selectedSmart.counterpartyMobile]]
                : []),
              ...(selectedSmart.note ? [['Note', selectedSmart.note]] : []),
              ...(selectedSmart.adminNotes
                ? [['Admin Notes', selectedSmart.adminNotes]]
                : []),
            ].map(([label, value]) => (
              <View key={label} style={styles.detailRow}>
                <Text style={styles.detailLabel}>{label}</Text>
                <Text style={styles.detailValue} selectable>
                  {value}
                </Text>
              </View>
            ))}
          </Card>
        ) : null}
      </BottomSheet>

      {/* Commission Transaction Detail Sheet */}
      <BottomSheet
        visible={selectedComm !== null}
        onClose={() => setSelectedComm(null)}
        title="Commission Details"
        subtitle={
          selectedComm ? formatDateTime(selectedComm.createdAt) : undefined
        }
      >
        {selectedComm ? (
          <Card variant="inset" style={styles.detailBox}>
            {[
              ['Type', formatTxnTypeLabel(selectedComm.type)],
              ['Amount', formatInr(Math.abs(Number(selectedComm.amount || 0)))],
              ...(selectedComm.status ? [['Status', selectedComm.status]] : []),
              ['Description', selectedComm.description || '—'],
              ...(selectedComm.reference
                ? [['Reference', selectedComm.reference]]
                : []),
              ...(selectedComm.level
                ? [['Level', `Level ${selectedComm.level}`]]
                : []),
              ...(selectedComm.fromUserName
                ? [['From', selectedComm.fromUserName]]
                : []),
            ].map(([label, value]) => (
              <View key={label} style={styles.detailRow}>
                <Text style={styles.detailLabel}>{label}</Text>
                <Text style={styles.detailValue} selectable>
                  {value}
                </Text>
              </View>
            ))}
          </Card>
        ) : null}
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
  pressed: {
    opacity: 0.78,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  miniStat: {
    flex: 1,
    padding: spacing.md,
    gap: 2,
  },
  miniLabel: {
    ...typography.caption,
    color: colors.text.muted,
  },
  miniValue: {
    fontFamily: fonts.bold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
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
  rowPressed: {
    backgroundColor: colors.slate[50],
  },
  iconCircle: {
    width: 40,
    height: 40,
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
    color: colors.text.primary,
  },
  detailBox: {
    gap: spacing.sm,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  detailLabel: {
    ...typography.label,
    color: colors.text.secondary,
  },
  detailValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    flexShrink: 1,
    textAlign: 'right',
  },
});
