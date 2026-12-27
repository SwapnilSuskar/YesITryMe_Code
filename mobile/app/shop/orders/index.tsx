import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronRight,
  Clock,
  Coins,
  Package,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  SkeletonList,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  fetchMyProductOrders,
  formatOrderDate,
  getOrderStatusMeta,
  type ProductOrder,
  type ProductOrderStatus,
} from '@/services/shopApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import { usePendingPaymentStore } from '@/store/usePendingPaymentStore';
import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  typography,
} from '@/theme/tokens';
import { formatMoney } from '@/utils/format';
import { tapLight } from '@/utils/haptics';

type FilterKey = 'all' | ProductOrderStatus;

const FILTER_OPTIONS: readonly { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All Orders' },
  { key: 'awaiting_payment', label: 'Awaiting Payment' },
  { key: 'payment_submitted', label: 'Verifying' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'rejected', label: 'Rejected' },
];

export default function MyOrdersScreen(): React.ReactElement {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const userId = useAuthStore((state) => state.user?.userId ?? '');
  const isOffline = useNetworkStore((state) => state.isOffline);
  const pendingByUser = usePendingPaymentStore((state) => state.byUser);

  const [selectedFilter, setSelectedFilter] = useState<FilterKey>('all');

  const ordersQuery = useQuery({
    queryKey: queryKeys.orders.mine(),
    queryFn: fetchMyProductOrders,
    enabled: isAuthenticated,
    staleTime: 15_000,
  });

  const pendingOrderIds = useMemo(() => {
    const entries = userId ? pendingByUser[userId] ?? [] : [];
    const set = new Set<string>();
    for (const entry of entries) {
      if (entry.purpose === 'product_order' && entry.referenceId) {
        set.add(entry.referenceId);
      }
    }
    return set;
  }, [pendingByUser, userId]);

  const orders = useMemo(
    () => ordersQuery.data ?? [],
    [ordersQuery.data],
  );

  const filteredOrders = useMemo(() => {
    if (selectedFilter === 'all') return orders;
    return orders.filter((order) => order.status === selectedFilter);
  }, [orders, selectedFilter]);

  const renderOrderCard = ({ item }: { item: ProductOrder }): React.ReactElement => {
    const statusMeta = getOrderStatusMeta(item.status);
    const hasPendingOnline =
      pendingOrderIds.has(item._id) && item.status === 'awaiting_payment';
    const totalUnits = item.items.reduce(
      (sum, line) => sum + (line.quantity || 0),
      0,
    );
    const firstItemTitle = item.items[0]?.title ?? 'Shop Order';
    const extraCount = Math.max(0, item.items.length - 1);

    return (
      <Pressable
        onPress={() => {
          void tapLight();
          router.push(`/shop/orders/${item._id}` as Href);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Order ${item.orderNumber}, ${statusMeta.label}, ${formatMoney(item.amountPayable)}`}
        style={({ pressed }) => [pressed && styles.cardPressed]}
      >
        <Card style={styles.orderCard}>
          <View style={styles.orderHeader}>
            <View style={styles.orderIdWrap}>
              <Text style={styles.orderNumber}>{item.orderNumber}</Text>
              <Text style={styles.orderDate}>
                {formatOrderDate(item.createdAt)}
              </Text>
            </View>

            <Badge
              label={hasPendingOnline ? 'Confirming…' : statusMeta.label}
              tone={hasPendingOnline ? 'info' : statusMeta.tone}
            />
          </View>

          <View style={styles.orderDivider} />

          <View style={styles.orderSummaryRow}>
            <View style={styles.itemIconWrap}>
              <Package size={18} color={colors.slate[600]} strokeWidth={2} />
            </View>
            <View style={styles.itemTextWrap}>
              <Text style={styles.itemTitle} numberOfLines={1}>
                {firstItemTitle}
                {extraCount > 0 ? ` + ${extraCount} more` : ''}
              </Text>
              <Text style={styles.itemMeta}>
                {totalUnits} {totalUnits === 1 ? 'unit' : 'units'}
                {item.paymentGateway === 'razorpay'
                  ? ' · Online Payment'
                  : item.paymentMethod
                    ? ` · ${item.paymentMethod}`
                    : ''}
              </Text>
            </View>
            <View style={styles.amountWrap}>
              <Text style={styles.amountText}>
                {formatMoney(item.amountPayable)}
              </Text>
              {item.coinDiscountRupees > 0 ? (
                <View style={styles.coinTag}>
                  <Coins size={10} color={colors.success.text} strokeWidth={2.4} />
                  <Text style={styles.coinTagText}>
                    −{formatMoney(item.coinDiscountRupees)}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.orderFooter}>
            {hasPendingOnline ? (
              <View style={styles.footerHintRow}>
                <Clock size={13} color={colors.info.text} strokeWidth={2.2} />
                <Text style={[styles.footerHint, styles.infoText]}>
                  Confirming your payment — tap to check status
                </Text>
              </View>
            ) : item.status === 'awaiting_payment' ? (
              <Text style={[styles.footerHint, styles.payNowText]}>
                Complete payment to confirm order
              </Text>
            ) : item.status === 'payment_submitted' ? (
              <Text style={styles.footerHint}>
                Payment proof submitted · Under review
              </Text>
            ) : (
              <Text style={styles.footerHint}>View bill & order details</Text>
            )}

            <View style={styles.viewAction}>
              <Text
                style={[
                  styles.viewActionText,
                  item.status === 'awaiting_payment' &&
                    !hasPendingOnline &&
                    styles.payNowText,
                ]}
              >
                {hasPendingOnline
                  ? 'Status'
                  : item.status === 'awaiting_payment'
                    ? 'Pay Now'
                    : 'Details'}
              </Text>
              <ChevronRight
                size={15}
                color={
                  item.status === 'awaiting_payment' && !hasPendingOnline
                    ? colors.brand.solid
                    : colors.slate[500]
                }
                strokeWidth={2.4}
              />
            </View>
          </View>
        </Card>
      </Pressable>
    );
  };

  return (
    <Screen edges={[]} offline={isOffline} style={styles.screen}>
      <Stack.Screen
        options={{
          title: 'My Orders',
          headerBackTitle: 'Shop',
          headerStyle: { backgroundColor: colors.white },
          headerTitleStyle: {
            fontFamily: fonts.semiBold,
            fontSize: 17,
            color: colors.text.primary,
          },
          headerShadowVisible: true,
        }}
      />

      {!isAuthenticated ? (
        <ScrollView contentContainerStyle={styles.authGateWrap}>
          <AuthGateCard
            title="Sign in to view your orders"
            description="Track order status, download bill details, and complete pending payments by signing in to your YesITryMe account."
            icon={<Package size={24} color={colors.brand.solid} strokeWidth={2} />}
          />
        </ScrollView>
      ) : (
        <FlatList
          data={ordersQuery.isLoading || ordersQuery.isError ? [] : filteredOrders}
          keyExtractor={(item) => item._id}
          renderItem={renderOrderCard}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={ordersQuery.isRefetching}
              onRefresh={() => void ordersQuery.refetch()}
              colors={[colors.brand.solid]}
              tintColor={colors.brand.solid}
            />
          }
          ListHeaderComponent={
            <View style={styles.headerWrap}>
              <View style={styles.trustRow}>
                <ShieldCheck
                  size={14}
                  color={colors.success.solid}
                  strokeWidth={2.2}
                />
                <Text style={styles.trustText}>
                  Server-verified totals · No hidden GST · Track every order
                </Text>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filtersScroll}
              >
                {FILTER_OPTIONS.map((option) => {
                  const active = selectedFilter === option.key;
                  const count =
                    option.key === 'all'
                      ? orders.length
                      : orders.filter((o) => o.status === option.key).length;
                  return (
                    <Pressable
                      key={option.key}
                      onPress={() => {
                        void tapLight();
                        setSelectedFilter(option.key);
                      }}
                      style={[
                        styles.filterChip,
                        active && styles.filterChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          active && styles.filterChipTextActive,
                        ]}
                      >
                        {option.label}
                        {count > 0 ? ` (${count})` : ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {ordersQuery.isLoading ? (
                <View style={styles.skeletonWrap}>
                  <SkeletonList count={4} lines={2} showAvatar showHeaderBadge />
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={() => {
            if (ordersQuery.isLoading) return null;
            if (ordersQuery.isError) {
              return (
                <ErrorState
                  title="Could not load orders"
                  message={
                    extractApiError(
                      ordersQuery.error,
                      'Please try again in a moment.',
                    ).message
                  }
                  onRetry={() => void ordersQuery.refetch()}
                />
              );
            }
            return (
              <EmptyState
                icon={
                  <ShoppingBag
                    size={28}
                    color={colors.slate[400]}
                    strokeWidth={1.7}
                  />
                }
                title={
                  selectedFilter === 'all'
                    ? 'No orders yet'
                    : 'No orders in this status'
                }
                description={
                  selectedFilter === 'all'
                    ? 'When you place an order in the YesITryMe shop, it will appear here so you can pay and track every step.'
                    : 'Try switching the status filter above to see your other orders.'
                }
                actionLabel={
                  selectedFilter === 'all' ? 'Browse Shop' : 'Show All Orders'
                }
                onAction={() => {
                  if (selectedFilter === 'all') {
                    router.replace('/(tabs)/shop');
                  } else {
                    setSelectedFilter('all');
                  }
                }}
              />
            );
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.slate[50],
  },
  authGateWrap: {
    padding: spacing.lg,
  },
  listContent: {
    paddingBottom: spacing.xxxl,
    gap: spacing.md,
    flexGrow: 1,
  },
  headerWrap: {
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  trustText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.text.secondary,
  },
  filtersScroll: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    gap: spacing.sm,
  },
  filterChip: {
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm,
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
    color: colors.slate[700],
  },
  filterChipTextActive: {
    fontFamily: fonts.semiBold,
    color: colors.white,
  },
  skeletonWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  cardPressed: {
    opacity: 0.92,
  },
  orderCard: {
    marginHorizontal: spacing.lg,
    gap: spacing.md,
    ...shadows.card,
  },
  orderHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  orderIdWrap: {
    flex: 1,
  },
  orderNumber: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  orderDate: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: 2,
  },
  orderDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  orderSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  itemIconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.slate[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTextWrap: {
    flex: 1,
  },
  itemTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
  },
  itemMeta: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: 2,
  },
  amountWrap: {
    alignItems: 'flex-end',
  },
  amountText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  coinTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 2,
  },
  coinTagText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.success.text,
    fontVariant: ['tabular-nums'],
  },
  orderFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.slate[50],
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  footerHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  footerHint: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text.secondary,
    flex: 1,
  },
  infoText: {
    color: colors.info.text,
  },
  payNowText: {
    color: colors.brand.solid,
    fontFamily: fonts.semiBold,
  },
  viewAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewActionText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.slate[700],
  },
});
