import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, router, type Href } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronRight, Coins, History, Smartphone } from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  SkeletonList,
} from '@/components/ui';
import {
  HISTORY_STATUS_FILTERS,
  findOperatorOption,
  getCircleLabel,
  getRechargeStatusMeta,
  getRechargeTypeLabel,
  type RechargeStatus,
} from '@/constants/recharge';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import { getRechargeHistory, type RechargeRecord } from '@/services/rechargeApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import { colors, fonts, radius, spacing } from '@/theme/tokens';
import { formatMoney } from '@/utils/format';
import { tapLight } from '@/utils/haptics';

const PAGE_LIMIT = 15;
const RECHARGE_TAB_ROUTE = '/(tabs)/recharge' as Href;

function formatTimestamp(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getDecimalPlaces(value: number): number {
  return Math.abs(value % 1) > 0.001 ? 2 : 0;
}

export default function RechargeHistoryScreen(): React.ReactElement {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const [statusFilter, setStatusFilter] = useState<'all' | RechargeStatus>('all');

  const historyQuery = useInfiniteQuery({
    queryKey: queryKeys.recharge.history({
      status: statusFilter,
      limit: PAGE_LIMIT,
    }),
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      getRechargeHistory({
        page: pageParam,
        limit: PAGE_LIMIT,
        status: statusFilter,
      }),
    getNextPageParam: (lastPage) => {
      const pagination = lastPage.data?.pagination;
      if (!pagination) return undefined;
      if (pagination.current < pagination.total) {
        return pagination.current + 1;
      }
      return undefined;
    },
    enabled: isAuthenticated,
    staleTime: 15_000,
  });

  const recharges: RechargeRecord[] = useMemo(() => {
    const pages = historyQuery.data?.pages ?? [];
    return pages.flatMap((page) => page.data?.recharges ?? []);
  }, [historyQuery.data]);

  const totalRecords =
    historyQuery.data?.pages?.[0]?.data?.pagination?.totalRecords ?? 0;

  const handleFilterPress = useCallback(
    (next: 'all' | RechargeStatus) => {
      if (next === statusFilter) return;
      void tapLight();
      setStatusFilter(next);
    },
    [statusFilter],
  );

  const handleLoadMore = useCallback(() => {
    if (historyQuery.hasNextPage && !historyQuery.isFetchingNextPage) {
      void historyQuery.fetchNextPage();
    }
  }, [historyQuery]);

  const renderHeader = (): React.ReactElement => (
    <View style={styles.filterHeader}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {HISTORY_STATUS_FILTERS.map((filter) => {
          const selected = filter.value === statusFilter;
          return (
            <Pressable
              key={filter.value}
              onPress={() => handleFilterPress(filter.value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.filterChip,
                selected && styles.filterChipActive,
                pressed && styles.filterChipPressed,
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  selected && styles.filterChipTextActive,
                ]}
              >
                {filter.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {!historyQuery.isLoading && recharges.length > 0 ? (
        <Text style={styles.countCaption}>
          {totalRecords} {totalRecords === 1 ? 'transaction' : 'transactions'}
        </Text>
      ) : null}
    </View>
  );

  const renderItem = ({ item }: { item: RechargeRecord }): React.ReactElement => {
    const opMeta = findOperatorOption(item.operator);
    const statusMeta = getRechargeStatusMeta(item.status);
    const circleLabel = getCircleLabel(item.circle);
    const netPaid =
      item.netAmount && item.netAmount > 0 ? item.netAmount : item.amount;
    const saved = item.discountAmount ?? 0;
    const coins = item.rechargeBonusCoins ?? 0;

    return (
      <Pressable
        onPress={() =>
          router.push(`/recharge/status/${encodeURIComponent(item._id)}` as Href)
        }
        accessibilityRole="button"
        accessibilityLabel={`${opMeta?.label ?? item.operator} recharge for ${item.mobileNumber}, ${statusMeta.label}`}
        style={({ pressed }) => [pressed && styles.cardPressed]}
      >
        <Card style={styles.itemCard}>
          <View style={styles.itemTop}>
            <View
              style={[
                styles.monogram,
                {
                  backgroundColor: opMeta?.softBg ?? colors.slate[100],
                  borderColor: opMeta?.softBorder ?? colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.monogramText,
                  { color: opMeta?.accentColor ?? colors.slate[700] },
                ]}
                numberOfLines={1}
              >
                {opMeta?.shortCode ?? 'R'}
              </Text>
            </View>

            <View style={styles.itemMain}>
              <View style={styles.itemTitleRow}>
                <Text style={styles.itemNumber} numberOfLines={1}>
                  {item.mobileNumber}
                </Text>
                <Badge
                  label={getRechargeTypeLabel(item.rechargeType)}
                  tone="neutral"
                />
              </View>
              <Text style={styles.itemMeta} numberOfLines={1}>
                {opMeta?.label ?? item.operator}
                {circleLabel ? ` • ${circleLabel}` : ''}
              </Text>
              <Text style={styles.itemDate} numberOfLines={1}>
                {formatTimestamp(item.createdAt)}
              </Text>
            </View>

            <View style={styles.itemRight}>
              <Text style={styles.itemAmount}>
                {formatMoney(netPaid, 'INR', getDecimalPlaces(netPaid))}
              </Text>
              <Badge label={statusMeta.label} tone={statusMeta.tone} />
            </View>
          </View>

          {saved > 0 || coins > 0 || item.aiTopUpOrderId ? (
            <View style={styles.itemFooter}>
              <View style={styles.perkRow}>
                {saved > 0 ? (
                  <Text style={styles.savedText}>
                    Saved {formatMoney(saved, 'INR', getDecimalPlaces(saved))}
                  </Text>
                ) : null}
                {coins > 0 && item.status === 'success' ? (
                  <View style={styles.coinsBadge}>
                    <Coins size={11} color={colors.brand.solid} strokeWidth={2.2} />
                    <Text style={styles.coinsText}>+{coins} coins</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.viewDetailHint}>
                <Text style={styles.viewDetailText}>Details</Text>
                <ChevronRight
                  size={14}
                  color={colors.slate[400]}
                  strokeWidth={2.2}
                />
              </View>
            </View>
          ) : null}
        </Card>
      </Pressable>
    );
  };

  return (
    <Screen edges={['bottom']} offline={isOffline}>
      <Stack.Screen
        options={{
          title: 'Recharge History',
          headerShown: true,
          headerStyle: { backgroundColor: colors.white },
          headerTitleStyle: {
            fontFamily: fonts.semiBold,
            fontSize: 18,
            color: colors.text.primary,
          },
          headerTintColor: colors.text.primary,
          headerShadowVisible: false,
        }}
      />

      {!isAuthenticated ? (
        <View style={styles.guestWrap}>
          <AuthGateCard
            title="Sign in to view History"
            description="Your mobile and DTH recharge receipts are private to your account."
            icon={<History size={24} color={colors.brand.solid} strokeWidth={2} />}
          />
        </View>
      ) : (
        <FlatList
          data={recharges}
          keyExtractor={(item) => item._id}
          renderItem={renderItem}
          ListHeaderComponent={renderHeader()}
          stickyHeaderIndices={[]}
          contentContainerStyle={[
            styles.listContent,
            recharges.length === 0 && styles.listEmptyGrow,
          ]}
          showsVerticalScrollIndicator={false}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={historyQuery.isRefetching && !historyQuery.isFetchingNextPage}
              onRefresh={() => {
                void historyQuery.refetch();
              }}
              colors={[colors.brand.solid]}
              tintColor={colors.brand.solid}
            />
          }
          ListEmptyComponent={
            historyQuery.isLoading ? (
              <SkeletonList count={5} style={styles.skeletonWrap} />
            ) : historyQuery.isError ? (
              <ErrorState
                title="Couldn't load history"
                message={extractApiError(
                  historyQuery.error,
                  'Please pull to refresh or try again.',
                ).message}
                onRetry={() => {
                  void historyQuery.refetch();
                }}
              />
            ) : (
              <EmptyState
                icon={
                  <Smartphone
                    size={24}
                    color={colors.slate[500]}
                    strokeWidth={1.8}
                  />
                }
                title={
                  statusFilter === 'all'
                    ? 'No recharges yet'
                    : `No ${statusFilter} recharges`
                }
                description={
                  statusFilter === 'all'
                    ? 'Your mobile prepaid, postpaid, and DTH recharge history will appear here.'
                    : 'Try switching the filter to see your other recharge transactions.'
                }
                actionLabel={
                  statusFilter === 'all' ? 'Make a Recharge' : 'Show All'
                }
                onAction={() => {
                  if (statusFilter === 'all') {
                    router.replace(RECHARGE_TAB_ROUTE);
                  } else {
                    setStatusFilter('all');
                  }
                }}
              />
            )
          }
          ListFooterComponent={
            historyQuery.isFetchingNextPage ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={colors.brand.solid} />
              </View>
            ) : recharges.length > 0 && !historyQuery.hasNextPage ? (
              <Text style={styles.endCaption}>You&apos;re all caught up</Text>
            ) : undefined
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  guestWrap: {
    flex: 1,
    padding: spacing.lg,
    justifyContent: 'center',
  },
  filterHeader: {
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  filterRow: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
    gap: spacing.sm,
  },
  filterChip: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 3,
  },
  filterChipActive: {
    backgroundColor: colors.brand.solid,
    borderColor: colors.brand.solid,
  },
  filterChipPressed: {
    opacity: 0.85,
  },
  filterChipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.slate[700],
  },
  filterChipTextActive: {
    fontFamily: fonts.semiBold,
    color: colors.white,
  },
  countCaption: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text.muted,
    paddingHorizontal: spacing.lg,
  },
  listContent: {
    paddingBottom: spacing.xxxl,
    gap: spacing.sm + 2,
  },
  listEmptyGrow: {
    flexGrow: 1,
  },
  skeletonWrap: {
    paddingHorizontal: spacing.lg,
  },
  cardPressed: {
    opacity: 0.88,
  },
  itemCard: {
    marginHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  monogram: {
    minWidth: 40,
    height: 40,
    paddingHorizontal: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monogramText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  itemMain: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    flexWrap: 'wrap',
  },
  itemNumber: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  itemMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text.secondary,
  },
  itemDate: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.text.muted,
    marginTop: 1,
  },
  itemRight: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  itemAmount: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  itemFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.slate[100],
  },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  savedText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.success.text,
  },
  coinsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  coinsText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.brand.softText,
  },
  viewDetailHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewDetailText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.slate[500],
  },
  footerLoader: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  endCaption: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text.muted,
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
});
