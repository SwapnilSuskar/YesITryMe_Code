import React, { useCallback, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet } from 'lucide-react-native';

import {
  Badge,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorState,
  GradientHeroCard,
  Screen,
  SectionHeader,
  SkeletonList,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  formatDateShort,
  formatDateTime,
  formatInr,
  formatPaymentMethodLabel,
  formatWithdrawalTypeLabel,
  getTDSHistory,
  type PayoutRecord,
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

const PAGE_LIMIT = 50;

export default function TdsHistoryScreen(): React.ReactElement {
  const isOffline = useNetworkStore((state) => state.isOffline);
  const [page, setPage] = useState(1);
  const [accumulated, setAccumulated] = useState<PayoutRecord[]>([]);
  const [selected, setSelected] = useState<PayoutRecord | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const tdsQuery = useQuery({
    queryKey: queryKeys.tds.history({ page, limit: PAGE_LIMIT }),
    queryFn: () => getTDSHistory(page, PAGE_LIMIT),
  });

  const currentItems = tdsQuery.data?.data?.tdsHistory ?? [];
  const rows = page === 1 ? currentItems : [...accumulated, ...currentItems];
  const pagination = tdsQuery.data?.data?.pagination;
  const summary = tdsQuery.data?.data?.summary;
  const hasMore = Boolean(pagination && page < pagination.totalPages);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setPage(1);
    setAccumulated([]);
    try {
      await tdsQuery.refetch();
    } finally {
      setRefreshing(false);
    }
  }, [tdsQuery]);

  const handleLoadMore = (): void => {
    if (!hasMore || tdsQuery.isFetching) return;
    void tapLight();
    setAccumulated(rows);
    setPage((prev) => prev + 1);
  };

  return (
    <Screen
      scroll
      edges={['bottom']}
      offline={isOffline}
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
      contentContainerStyle={styles.container}
    >
      <Stack.Screen options={{ title: 'TDS History' }} />

      <GradientHeroCard variant="dark" rounded="xl">
        <View style={styles.heroHeader}>
          <View style={styles.heroIcon}>
            <FileSpreadsheet size={20} color="#FDBA94" strokeWidth={2.2} />
          </View>
          <View style={styles.ratePill}>
            <Text style={styles.rateText}>2% TDS Rate</Text>
          </View>
        </View>
        <Text style={styles.heroLabel}>Total TDS Deducted</Text>
        <Text style={styles.heroValue}>{formatInr(summary?.totalTDS ?? 0)}</Text>
        <Text style={styles.heroMeta}>
          Across {summary?.totalTransactions ?? 0} payout transaction
          {(summary?.totalTransactions ?? 0) === 1 ? '' : 's'}
        </Text>
      </GradientHeroCard>

      <Card variant="inset" style={styles.noteCard}>
        <Text style={styles.noteText}>
          TDS (2%) is calculated on gross payout requests alongside the 10%
          admin charge. Tap any record below for the full itemized breakdown.
        </Text>
      </Card>

      <SectionHeader title="Deduction Records" />

      {tdsQuery.isLoading && page === 1 ? (
        <SkeletonList count={4} />
      ) : tdsQuery.isError && rows.length === 0 ? (
        <ErrorState
          title="Could not load TDS history"
          message={extractApiError(tdsQuery.error).message}
          onRetry={() => void handleRefresh()}
        />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No TDS deductions yet"
            description="Your 2% TDS deduction records will appear here once you submit payout requests."
          />
        </Card>
      ) : (
        <Card padded={false} style={styles.listCard}>
          {rows.map((item, idx) => (
            <Pressable
              key={item._id}
              onPress={() => {
                void tapLight();
                setSelected(item);
              }}
              style={({ pressed }) => [
                styles.row,
                idx < rows.length - 1 && styles.rowDivider,
                pressed && styles.rowPressed,
              ]}
            >
              <View style={styles.rowTop}>
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>
                    {formatWithdrawalTypeLabel(
                      item.withdrawalType,
                      item.fundType,
                      item.incomeType,
                    )}
                  </Text>
                  <Text style={styles.rowDate}>
                    {formatDateShort(item.requestDate || item.createdAt)} · Gross{' '}
                    {formatInr(item.amount)}
                  </Text>
                </View>
                <View style={styles.rowRight}>
                  <Text style={styles.tdsAmount}>-{formatInr(item.tds)}</Text>
                  <Badge label={item.status} tone={statusTone(item.status)} />
                </View>
              </View>
            </Pressable>
          ))}
        </Card>
      )}

      {hasMore ? (
        <Button
          title={tdsQuery.isFetching ? 'Loading…' : 'Load More'}
          variant="outline"
          loading={tdsQuery.isFetching}
          disabled={tdsQuery.isFetching}
          onPress={handleLoadMore}
        />
      ) : null}

      <BottomSheet
        visible={selected !== null}
        onClose={() => setSelected(null)}
        title="TDS Record Details"
        subtitle={
          selected
            ? formatDateTime(selected.requestDate || selected.createdAt)
            : undefined
        }
      >
        {selected ? (
          <Card variant="inset" style={styles.detailBox}>
            {[
              [
                'Source',
                formatWithdrawalTypeLabel(
                  selected.withdrawalType,
                  selected.fundType,
                  selected.incomeType,
                ),
              ],
              ['Status', selected.status],
              ['Payment Method', formatPaymentMethodLabel(selected.paymentMethod)],
              ['Gross Amount', formatInr(selected.amount)],
              ['Admin Charge (10%)', `-${formatInr(selected.adminCharge)}`],
              ['TDS (2%)', `-${formatInr(selected.tds)}`],
              ['Net Payout (88%)', formatInr(selected.netAmount)],
              ...(selected.processedDate
                ? [['Processed On', formatDateTime(selected.processedDate)]]
                : []),
            ].map(([label, value]) => (
              <View key={label} style={styles.detailRow}>
                <Text style={styles.detailLabel}>{label}</Text>
                <Text style={styles.detailValue}>{value}</Text>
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
  flex: {
    flex: 1,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  heroIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255, 78, 0, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 78, 0, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratePill: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderColor: 'rgba(255,255,255,0.18)',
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
  heroValue: {
    fontFamily: fonts.bold,
    fontSize: 32,
    color: colors.white,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  heroMeta: {
    ...typography.caption,
    color: '#94A3B8',
    marginTop: spacing.xs,
  },
  noteCard: {
    paddingVertical: spacing.md,
  },
  noteText: {
    ...typography.caption,
    color: colors.text.secondary,
  },
  listCard: {
    overflow: 'hidden',
  },
  row: {
    padding: spacing.lg,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowPressed: {
    backgroundColor: colors.slate[50],
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  rowTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.text.primary,
  },
  rowDate: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: 2,
  },
  rowRight: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  tdsAmount: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.danger.text,
    fontVariant: ['tabular-nums'],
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
    fontVariant: ['tabular-nums'],
  },
});
