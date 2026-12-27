import React, { useMemo } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Stack, router, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Coins,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  Screen,
} from '@/components/ui';
import { queryKeys } from '@/services/queries';
import {
  computeOrderPreview,
  DEFAULT_FLAT_DELIVERY_CHARGE,
  fetchShopConfig,
  useSyncCartOwner,
} from '@/services/shopApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useCartStore, type CartItem } from '@/store/useCartStore';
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
import { tapLight, tapMedium } from '@/utils/haptics';

const MAX_QTY = 25;

export default function CartScreen(): React.ReactElement {
  useSyncCartOwner();

  const insets = useSafeAreaInsets();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const items = useCartStore((state) => state.items);
  const updateQty = useCartStore((state) => state.updateQty);
  const removeItem = useCartStore((state) => state.removeItem);

  const configQuery = useQuery({
    queryKey: queryKeys.shop.config,
    queryFn: fetchShopConfig,
    staleTime: 5 * 60_000,
  });

  const flatDeliveryCharge =
    configQuery.data?.flatDeliveryCharge ?? DEFAULT_FLAT_DELIVERY_CHARGE;

  const totalCount = useMemo(
    () => items.reduce((sum, entry) => sum + (entry.quantity || 0), 0),
    [items],
  );

  const subtotal = useMemo(
    () =>
      items.reduce(
        (sum, entry) =>
          sum + (Number(entry.unitPrice) || 0) * (entry.quantity || 0),
        0,
      ),
    [items],
  );

  const preview = useMemo(
    () =>
      computeOrderPreview({
        subtotal,
        flatDeliveryCharge,
        coinBalance: 0,
        requestedCoinRupees: 0,
      }),
    [subtotal, flatDeliveryCharge],
  );

  const bottomPadding = Math.max(insets.bottom, spacing.md);

  const handleCheckoutPress = (): void => {
    void tapLight();
    if (!isAuthenticated) {
      router.push('/(auth)/login');
      return;
    }
    router.push('/shop/checkout' as Href);
  };

  const renderCartItem = ({ item }: { item: CartItem }): React.ReactElement => {
    const lineSubtotal = (Number(item.unitPrice) || 0) * (item.quantity || 0);

    return (
      <Card style={styles.itemCard}>
        <Pressable
          onPress={() => {
            void tapLight();
            router.push(`/shop/product/${item.productId}` as Href);
          }}
          style={styles.thumbWrap}
        >
          {item.imageUrl ? (
            <Image
              source={{ uri: item.imageUrl }}
              style={styles.thumbImage}
              contentFit="cover"
              transition={200}
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.thumbFallback}>
              <ShoppingBag size={22} color={colors.slate[300]} strokeWidth={1.6} />
            </View>
          )}
        </Pressable>

        <View style={styles.itemBody}>
          <View style={styles.itemTopRow}>
            <Pressable
              onPress={() => {
                void tapLight();
                router.push(`/shop/product/${item.productId}` as Href);
              }}
              style={styles.itemTitleWrap}
            >
              <Text style={styles.itemTitle} numberOfLines={2}>
                {item.title}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void tapMedium();
                removeItem(item.productId, item.packageName);
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${item.title} from cart`}
              style={({ pressed }) => [
                styles.removeBtn,
                pressed && styles.removeBtnPressed,
              ]}
            >
              <Trash2 size={16} color={colors.slate[400]} strokeWidth={2} />
            </Pressable>
          </View>

          <View style={styles.variantMetaRow}>
            <Badge label={item.packageName} tone="neutral" />
            <Text style={styles.unitPrice}>
              {formatMoney(item.unitPrice)} each
            </Text>
          </View>

          <View style={styles.itemBottomRow}>
            <View style={styles.stepper}>
              <Pressable
                onPress={() => {
                  void tapLight();
                  updateQty(item.productId, item.packageName, item.quantity - 1);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Decrease quantity of ${item.title}`}
                style={({ pressed }) => [
                  styles.stepperBtn,
                  pressed && styles.stepperBtnPressed,
                ]}
              >
                {item.quantity === 1 ? (
                  <Trash2 size={13} color={colors.danger.solid} strokeWidth={2.2} />
                ) : (
                  <Minus size={14} color={colors.slate[800]} strokeWidth={2.4} />
                )}
              </Pressable>

              <Text style={styles.stepperValue}>{item.quantity}</Text>

              <Pressable
                onPress={() => {
                  void tapLight();
                  updateQty(
                    item.productId,
                    item.packageName,
                    Math.min(MAX_QTY, item.quantity + 1),
                  );
                }}
                disabled={item.quantity >= MAX_QTY}
                accessibilityRole="button"
                accessibilityLabel={`Increase quantity of ${item.title}`}
                style={({ pressed }) => [
                  styles.stepperBtn,
                  item.quantity >= MAX_QTY && styles.stepperBtnDisabled,
                  pressed &&
                    item.quantity < MAX_QTY &&
                    styles.stepperBtnPressed,
                ]}
              >
                <Plus
                  size={14}
                  color={
                    item.quantity >= MAX_QTY
                      ? colors.slate[300]
                      : colors.slate[800]
                  }
                  strokeWidth={2.4}
                />
              </Pressable>
            </View>

            <Text style={styles.lineTotal}>{formatMoney(lineSubtotal)}</Text>
          </View>
        </View>
      </Card>
    );
  };

  return (
    <Screen edges={[]} offline={isOffline} style={styles.screen}>
      <Stack.Screen
        options={{
          title: totalCount > 0 ? `Your Cart (${totalCount})` : 'Your Cart',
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

      {items.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon={<ShoppingBag size={30} color={colors.slate[400]} strokeWidth={1.7} />}
            title="Your cart is empty"
            description="Explore quality physical products in the YesITryMe shop and add items to your cart."
            actionLabel="Browse Shop"
            onAction={() => router.replace('/(tabs)/shop')}
          />
          {isAuthenticated ? (
            <Button
              title="View My Orders"
              variant="outline"
              size="sm"
              onPress={() => router.push('/shop/orders' as Href)}
              style={styles.ordersShortcutBtn}
            />
          ) : null}
        </View>
      ) : (
        <>
          <FlatList
            data={items}
            keyExtractor={(item) => `${item.productId}::${item.packageName}`}
            renderItem={renderCartItem}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: 120 + bottomPadding },
            ]}
            ListFooterComponent={
              <View style={styles.footerSection}>
                {/* Coins Teaser */}
                <Card variant="accent" style={styles.coinsCard}>
                  <View style={styles.coinsIconWrap}>
                    <Coins size={18} color={colors.brand.solid} strokeWidth={2.2} />
                  </View>
                  <View style={styles.coinsTextWrap}>
                    <Text style={styles.coinsTitle}>
                      Apply Coins at Checkout
                    </Text>
                    <Text style={styles.coinsDesc}>
                      Save up to {formatMoney(preview.maxCoinDiscountRupees)}{' '}
                      (20% of product subtotal) · 100 coins = ₹1.
                    </Text>
                  </View>
                </Card>

                {/* Bill Estimate Card */}
                <Card style={styles.summaryCard}>
                  <Text style={styles.summaryHeading}>Bill Estimate</Text>

                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>
                      Product Subtotal ({totalCount}{' '}
                      {totalCount === 1 ? 'item' : 'items'})
                    </Text>
                    <Text style={styles.summaryValue}>
                      {formatMoney(preview.subtotal)}
                    </Text>
                  </View>

                  <View style={styles.summaryRow}>
                    <View style={styles.deliveryLabelRow}>
                      <Truck size={14} color={colors.slate[500]} strokeWidth={2} />
                      <Text style={styles.summaryLabel}>
                        Flat Delivery (per order)
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.summaryValue,
                        preview.deliveryTotal === 0 && styles.freeText,
                      ]}
                    >
                      {preview.deliveryTotal === 0
                        ? 'FREE'
                        : formatMoney(preview.deliveryTotal)}
                    </Text>
                  </View>

                  <View style={styles.summaryDivider} />

                  <View style={styles.summaryRow}>
                    <Text style={styles.totalLabel}>Estimated Total</Text>
                    <Text style={styles.totalValue}>
                      {formatMoney(preview.estimatedPayable)}
                    </Text>
                  </View>

                  <Text style={styles.estimateDisclaimer}>
                    Estimate only. Final prices, delivery charge, and coin
                    discount cap are verified by the server when you place your
                    order.
                  </Text>
                </Card>

                {/* Trust Strip */}
                <View style={styles.trustRow}>
                  <ShieldCheck
                    size={15}
                    color={colors.success.solid}
                    strokeWidth={2.2}
                  />
                  <Text style={styles.trustText}>
                    Server-verified totals · No hidden GST · Track every order
                  </Text>
                </View>

                {!isAuthenticated ? (
                  <Text style={styles.guestNote}>
                    Your cart items stay saved while you sign in to complete
                    your order.
                  </Text>
                ) : null}
              </View>
            }
          />

          {/* Sticky Bottom Checkout Bar */}
          <View style={[styles.bottomBar, { paddingBottom: bottomPadding }]}>
            <View style={styles.bottomTotalWrap}>
              <Text style={styles.bottomTotalLabel}>Estimated Total</Text>
              <Text style={styles.bottomTotalValue}>
                {formatMoney(preview.estimatedPayable)}
              </Text>
            </View>

            <Button
              title={isAuthenticated ? 'Proceed to Checkout' : 'Sign In to Checkout'}
              variant="primary"
              onPress={handleCheckoutPress}
              rightIcon={
                <ArrowRight size={16} color={colors.white} strokeWidth={2.4} />
              }
              style={styles.checkoutBtn}
            />
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.slate[50],
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingBottom: spacing.huge,
  },
  ordersShortcutBtn: {
    marginTop: -spacing.lg,
  },
  listContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  itemCard: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
  },
  thumbWrap: {
    width: 84,
    height: 84,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.slate[100],
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: {
    flex: 1,
    justifyContent: 'space-between',
    gap: spacing.xs + 2,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  itemTitleWrap: {
    flex: 1,
  },
  itemTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text.primary,
  },
  removeBtn: {
    padding: 4,
    borderRadius: radius.sm,
  },
  removeBtnPressed: {
    backgroundColor: colors.slate[100],
  },
  variantMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  unitPrice: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text.muted,
    fontVariant: ['tabular-nums'],
  },
  itemBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    backgroundColor: colors.slate[100],
    borderRadius: radius.full,
    padding: 3,
  },
  stepperBtn: {
    width: 30,
    height: 30,
    borderRadius: radius.full,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.subtle,
  },
  stepperBtnPressed: {
    backgroundColor: colors.slate[200],
  },
  stepperBtnDisabled: {
    backgroundColor: colors.slate[50],
    shadowOpacity: 0,
    elevation: 0,
  },
  stepperValue: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text.primary,
    minWidth: 22,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  lineTotal: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  footerSection: {
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  coinsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md + 2,
  },
  coinsIconWrap: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinsTextWrap: {
    flex: 1,
  },
  coinsTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brand.softText,
  },
  coinsDesc: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  summaryCard: {
    gap: spacing.md,
  },
  summaryHeading: {
    ...typography.subheading,
    color: colors.text.primary,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  deliveryLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  summaryLabel: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.text.secondary,
  },
  summaryValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  freeText: {
    color: colors.success.text,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: colors.border,
  },
  totalLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text.primary,
  },
  totalValue: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  estimateDisclaimer: {
    ...typography.caption,
    color: colors.text.muted,
    backgroundColor: colors.slate[50],
    borderRadius: radius.sm,
    padding: spacing.sm + 2,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingVertical: spacing.xs,
  },
  trustText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text.secondary,
  },
  guestNote: {
    ...typography.caption,
    textAlign: 'center',
    color: colors.text.muted,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    ...shadows.floating,
  },
  bottomTotalWrap: {
    flexShrink: 0,
  },
  bottomTotalLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.text.muted,
  },
  bottomTotalValue: {
    fontFamily: fonts.bold,
    fontSize: 19,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  checkoutBtn: {
    flex: 1,
    maxWidth: 220,
  },
});
