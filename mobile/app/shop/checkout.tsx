import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Stack, router, type Href } from 'expo-router';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Coins,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { z } from 'zod';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Screen,
  SkeletonBlock,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  COINS_PER_RUPEE,
  computeOrderPreview,
  createProductOrder,
  DEFAULT_FLAT_DELIVERY_CHARGE,
  fetchCoinBalance,
  fetchShopConfig,
  useSyncCartOwner,
  type CreateOrderPayload,
} from '@/services/shopApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useCartStore } from '@/store/useCartStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  typography,
} from '@/theme/tokens';
import { formatAmount, formatMoney, normalizeMobile } from '@/utils/format';
import { notifyError, notifySuccess, tapLight } from '@/utils/haptics';

const shippingSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Enter recipient full name')
    .max(100, 'Name is too long'),
  mobile: z
    .string()
    .trim()
    .regex(/^\d{10}$/, 'Enter a valid 10-digit mobile number'),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
  address: z
    .string()
    .trim()
    .min(5, 'Enter complete delivery address')
    .max(400, 'Address is too long'),
});

type ShippingFormValues = z.infer<typeof shippingSchema>;

export default function CheckoutScreen(): React.ReactElement {
  useSyncCartOwner();

  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const user = useAuthStore((state) => state.user);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const items = useCartStore((state) => state.items);
  const clearCurrentCart = useCartStore((state) => state.clearCurrentCart);

  const [coinRupeesInput, setCoinRupeesInput] = useState('0');
  const [itemsExpanded, setItemsExpanded] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [orderPlaced, setOrderPlaced] = useState(false);

  const inFlightRef = useRef(false);
  const prefilledRef = useRef(false);

  const defaultFullName = useMemo(() => {
    if (!user) return '';
    return `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
  }, [user]);

  const defaultAddress = useMemo(() => {
    if (!user) return '';
    return [user.address, user.city, user.state]
      .map((part) => (typeof part === 'string' ? part.trim() : ''))
      .filter(Boolean)
      .join(', ');
  }, [user]);

  const {
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<ShippingFormValues>({
    resolver: zodResolver(shippingSchema),
    defaultValues: {
      fullName: defaultFullName,
      mobile: user?.mobile ? normalizeMobile(user.mobile) : '',
      pincode: '',
      address: defaultAddress,
    },
  });

  useEffect(() => {
    if (!user || prefilledRef.current) return;
    prefilledRef.current = true;
    if (!getValues('fullName') && defaultFullName) {
      setValue('fullName', defaultFullName);
    }
    if (!getValues('mobile') && user.mobile) {
      setValue('mobile', normalizeMobile(user.mobile));
    }
    if (!getValues('address') && defaultAddress) {
      setValue('address', defaultAddress);
    }
  }, [user, defaultFullName, defaultAddress, getValues, setValue]);

  const configQuery = useQuery({
    queryKey: queryKeys.shop.config,
    queryFn: fetchShopConfig,
    staleTime: 5 * 60_000,
  });

  const coinsQuery = useQuery({
    queryKey: queryKeys.coins.balance,
    queryFn: fetchCoinBalance,
    enabled: isAuthenticated,
    staleTime: 30_000,
  });

  const flatDeliveryCharge =
    configQuery.data?.flatDeliveryCharge ?? DEFAULT_FLAT_DELIVERY_CHARGE;
  const coinBalance = coinsQuery.data?.balance ?? 0;

  const subtotal = useMemo(
    () =>
      items.reduce(
        (sum, entry) =>
          sum + (Number(entry.unitPrice) || 0) * (entry.quantity || 0),
        0,
      ),
    [items],
  );

  const totalCount = useMemo(
    () => items.reduce((sum, entry) => sum + (entry.quantity || 0), 0),
    [items],
  );

  const parsedCoinInput = useMemo(() => {
    const cleaned = coinRupeesInput.replace(/[^0-9.]/g, '');
    const num = Number(cleaned);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [coinRupeesInput]);

  const preview = useMemo(
    () =>
      computeOrderPreview({
        subtotal,
        flatDeliveryCharge,
        coinBalance,
        requestedCoinRupees: parsedCoinInput,
      }),
    [subtotal, flatDeliveryCharge, coinBalance, parsedCoinInput],
  );

  const createOrderMutation = useMutation({
    mutationFn: (payload: CreateOrderPayload) => createProductOrder(payload),
    retry: 0,
    onSuccess: (createdOrder) => {
      setOrderPlaced(true);
      clearCurrentCart();
      void notifySuccess();
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.coins.all });
      router.replace(`/shop/orders/${createdOrder._id}` as Href);
    },
    onError: (err) => {
      inFlightRef.current = false;
      void notifyError();
      const info = extractApiError(
        err,
        'Could not create your order. Please review your details and try again.',
      );
      setSubmitError(info.message);
    },
  });

  const submitOrder = (values: ShippingFormValues): void => {
    if (inFlightRef.current || createOrderMutation.isPending) {
      return;
    }
    if (items.length === 0) {
      Alert.alert('Cart is empty', 'Please add products before placing an order.');
      return;
    }

    setSubmitError(null);
    inFlightRef.current = true;

    const payload: CreateOrderPayload = {
      items: items.map((entry) => ({
        productId: entry.productId,
        packageName: entry.packageName,
        quantity: entry.quantity,
      })),
      shipping: {
        fullName: values.fullName.trim(),
        mobile: normalizeMobile(values.mobile),
        pincode: values.pincode.trim(),
        address: values.address.trim(),
      },
      coinDiscountRupees: preview.coinDiscountRupees,
    };

    createOrderMutation.mutate(payload);
  };

  const handlePlaceOrderPress = (): void => {
    if (inFlightRef.current || createOrderMutation.isPending) {
      return;
    }
    void handleSubmit(submitOrder)();
  };

  const bottomPadding = Math.max(insets.bottom, spacing.md);

  return (
    <Screen
      edges={[]}
      offline={isOffline}
      keyboardAvoiding
      style={styles.screen}
    >
      <Stack.Screen
        options={{
          title: 'Checkout',
          headerBackTitle: 'Cart',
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
            title="Sign in to checkout"
            description="Your cart items are saved safely. Sign in or create an account to enter your delivery address and place your order."
            icon={
              <ShoppingBag size={24} color={colors.brand.solid} strokeWidth={2} />
            }
          />
        </ScrollView>
      ) : items.length === 0 && !orderPlaced ? (
        <EmptyState
          icon={<ShoppingBag size={30} color={colors.slate[400]} strokeWidth={1.7} />}
          title="Your cart is empty"
          description="Add physical products from the shop to proceed with checkout."
          actionLabel="Browse Shop"
          onAction={() => router.replace('/(tabs)/shop')}
        />
      ) : (
        <>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: 118 + bottomPadding },
            ]}
          >
            {/* Error Banner */}
            {submitError ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <AlertCircle
                  size={18}
                  color={colors.danger.solid}
                  strokeWidth={2.2}
                />
                <Text style={styles.errorBannerText}>{submitError}</Text>
              </View>
            ) : null}

            {/* Order Items Summary (Collapsible) */}
            <Card padded={false} style={styles.itemsSummaryCard}>
              <Pressable
                onPress={() => {
                  void tapLight();
                  setItemsExpanded((prev) => !prev);
                }}
                style={styles.itemsSummaryHeader}
              >
                <View style={styles.itemsSummaryLeft}>
                  <View style={styles.iconCircleSoft}>
                    <ShoppingBag
                      size={16}
                      color={colors.brand.solid}
                      strokeWidth={2.2}
                    />
                  </View>
                  <View>
                    <Text style={styles.itemsSummaryTitle}>
                      {totalCount} {totalCount === 1 ? 'item' : 'items'} in your order
                    </Text>
                    <Text style={styles.itemsSummarySub}>
                      Subtotal preview: {formatMoney(preview.subtotal)}
                    </Text>
                  </View>
                </View>

                {itemsExpanded ? (
                  <ChevronUp size={18} color={colors.slate[500]} strokeWidth={2} />
                ) : (
                  <ChevronDown size={18} color={colors.slate[500]} strokeWidth={2} />
                )}
              </Pressable>

              {itemsExpanded ? (
                <View style={styles.itemsListWrap}>
                  {items.map((item) => (
                    <View
                      key={`${item.productId}::${item.packageName}`}
                      style={styles.orderLine}
                    >
                      <View style={styles.orderLineThumb}>
                        {item.imageUrl ? (
                          <Image
                            source={{ uri: item.imageUrl }}
                            style={styles.orderLineImg}
                            contentFit="cover"
                            transition={150}
                          />
                        ) : (
                          <ShoppingBag
                            size={16}
                            color={colors.slate[300]}
                            strokeWidth={1.6}
                          />
                        )}
                      </View>
                      <View style={styles.orderLineInfo}>
                        <Text style={styles.orderLineTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Text style={styles.orderLineMeta}>
                          {item.packageName} · Qty {item.quantity}
                        </Text>
                      </View>
                      <Text style={styles.orderLinePrice}>
                        {formatMoney(item.unitPrice * item.quantity)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </Card>

            {/* Shipping Address */}
            <Card style={styles.formCard}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.iconCircleSoft}>
                  <MapPin size={16} color={colors.brand.solid} strokeWidth={2.2} />
                </View>
                <View style={styles.cardHeaderText}>
                  <Text style={styles.cardTitle}>Delivery Address</Text>
                  <Text style={styles.cardSubtitle}>
                    Where should we deliver your order?
                  </Text>
                </View>
              </View>

              <View style={styles.formFields}>
                <Controller
                  control={control}
                  name="fullName"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <Input
                      label="Full Name"
                      required
                      placeholder="Recipient full name"
                      autoCapitalize="words"
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                      error={errors.fullName?.message}
                    />
                  )}
                />

                <View style={styles.rowFields}>
                  <View style={styles.flexField}>
                    <Controller
                      control={control}
                      name="mobile"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <Input
                          label="Mobile Number"
                          required
                          placeholder="10-digit mobile"
                          keyboardType="phone-pad"
                          maxLength={10}
                          value={value}
                          onBlur={onBlur}
                          onChangeText={(text) =>
                            onChange(text.replace(/\D/g, '').slice(0, 10))
                          }
                          error={errors.mobile?.message}
                        />
                      )}
                    />
                  </View>

                  <View style={styles.pincodeField}>
                    <Controller
                      control={control}
                      name="pincode"
                      render={({ field: { onChange, onBlur, value } }) => (
                        <Input
                          label="Pincode"
                          required
                          placeholder="6 digits"
                          keyboardType="number-pad"
                          maxLength={6}
                          value={value}
                          onBlur={onBlur}
                          onChangeText={(text) =>
                            onChange(text.replace(/\D/g, '').slice(0, 6))
                          }
                          error={errors.pincode?.message}
                        />
                      )}
                    />
                  </View>
                </View>

                <Controller
                  control={control}
                  name="address"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <Input
                      label="Full Address"
                      required
                      placeholder="House/Flat no., Street, Area, Landmark, City, State"
                      multiline
                      numberOfLines={3}
                      textAlignVertical="top"
                      style={styles.addressInput}
                      value={value}
                      onBlur={onBlur}
                      onChangeText={onChange}
                      error={errors.address?.message}
                    />
                  )}
                />
              </View>
            </Card>

            {/* Coin Discount Card */}
            <Card style={styles.coinsCard}>
              <View style={styles.cardHeaderRow}>
                <View style={[styles.iconCircleSoft, styles.iconCircleAmber]}>
                  <Coins size={16} color={colors.pending.solid} strokeWidth={2.2} />
                </View>
                <View style={styles.cardHeaderText}>
                  <Text style={styles.cardTitle}>Use Coins Discount</Text>
                  <Text style={styles.cardSubtitle}>
                    {COINS_PER_RUPEE} coins = ₹1 · Max 20% of product subtotal
                  </Text>
                </View>
              </View>

              {coinsQuery.isLoading ? (
                <SkeletonBlock width="100%" height={46} borderRadius={radius.md} />
              ) : (
                <>
                  <View style={styles.coinStatsRow}>
                    <View style={styles.coinStatBox}>
                      <Text style={styles.coinStatLabel}>Available Balance</Text>
                      <Text style={styles.coinStatValue}>
                        {formatAmount(coinBalance)} coins
                      </Text>
                    </View>
                    <View style={styles.coinStatDivider} />
                    <View style={styles.coinStatBox}>
                      <Text style={styles.coinStatLabel}>Max for this order</Text>
                      <Text style={[styles.coinStatValue, styles.coinStatAccent]}>
                        {formatMoney(preview.maxApplicableRupees)}
                      </Text>
                    </View>
                  </View>

                  {preview.maxApplicableRupees > 0 ? (
                    <>
                      <View style={styles.coinChipsRow}>
                        <Pressable
                          onPress={() => {
                            void tapLight();
                            setCoinRupeesInput('0');
                          }}
                          style={[
                            styles.coinChip,
                            preview.coinDiscountRupees === 0 &&
                              styles.coinChipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.coinChipText,
                              preview.coinDiscountRupees === 0 &&
                                styles.coinChipTextActive,
                            ]}
                          >
                            Don&apos;t use
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => {
                            void tapLight();
                            setCoinRupeesInput(
                              String(preview.maxApplicableRupees),
                            );
                          }}
                          style={[
                            styles.coinChip,
                            preview.coinDiscountRupees ===
                              preview.maxApplicableRupees &&
                              styles.coinChipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.coinChipText,
                              preview.coinDiscountRupees ===
                                preview.maxApplicableRupees &&
                                styles.coinChipTextActive,
                            ]}
                          >
                            Apply Max ({formatMoney(preview.maxApplicableRupees)})
                          </Text>
                        </Pressable>
                      </View>

                      <Input
                        label="Discount Amount (₹)"
                        keyboardType="decimal-pad"
                        placeholder="0"
                        value={coinRupeesInput}
                        onChangeText={(text) => {
                          const cleaned = text.replace(/[^0-9.]/g, '');
                          const parts = cleaned.split('.');
                          const normalized =
                            parts.length > 2
                              ? `${parts[0]}.${parts.slice(1).join('')}`
                              : cleaned;
                          setCoinRupeesInput(normalized);
                        }}
                        helperText={
                          preview.coinsApplied > 0
                            ? `Preview: ${formatAmount(preview.coinsApplied)} coins (−${formatMoney(preview.coinDiscountRupees)}). Final spendable coins are verified by the server.`
                            : `Enter up to ₹${preview.maxApplicableRupees} (excludes delivery).`
                        }
                      />
                    </>
                  ) : (
                    <Text style={styles.noCoinsText}>
                      {coinBalance === 0
                        ? 'You have no coins available yet. Earn coins through YesITryMe to unlock up to 20% off future orders.'
                        : 'Minimum coin balance needed to apply a discount on this order.'}
                    </Text>
                  )}
                </>
              )}
            </Card>

            {/* Bill Summary Card */}
            <Card style={styles.summaryCard}>
              <Text style={styles.cardTitle}>Bill Preview</Text>

              <View style={styles.summaryRows}>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Product Subtotal</Text>
                  <Text style={styles.summaryValue}>
                    {formatMoney(preview.subtotal)}
                  </Text>
                </View>

                <View style={styles.summaryRow}>
                  <View style={styles.deliveryRowLabel}>
                    <Truck size={14} color={colors.slate[500]} strokeWidth={2} />
                    <Text style={styles.summaryLabel}>Flat Delivery Charge</Text>
                  </View>
                  <Text
                    style={[
                      styles.summaryValue,
                      preview.deliveryTotal === 0 && styles.greenText,
                    ]}
                  >
                    {preview.deliveryTotal === 0
                      ? 'FREE'
                      : formatMoney(preview.deliveryTotal)}
                  </Text>
                </View>

                {preview.coinDiscountRupees > 0 ? (
                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryLabel, styles.greenText]}>
                      Coins Discount ({formatAmount(preview.coinsApplied)} coins)
                    </Text>
                    <Text style={[styles.summaryValue, styles.greenText]}>
                      −{formatMoney(preview.coinDiscountRupees)}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.summaryDivider} />

                <View style={styles.summaryRow}>
                  <Text style={styles.totalLabel}>Estimated Payable</Text>
                  <Text style={styles.totalValue}>
                    {formatMoney(preview.estimatedPayable)}
                  </Text>
                </View>
              </View>

              <View style={styles.trustBanner}>
                <ShieldCheck
                  size={15}
                  color={colors.success.solid}
                  strokeWidth={2.2}
                />
                <Text style={styles.trustBannerText}>
                  Server-verified totals · No hidden GST · Next step: pay via
                  UPI QR, online checkout, or screenshot proof.
                </Text>
              </View>
            </Card>
          </ScrollView>

          {/* Sticky Bottom Place Order Bar */}
          <View style={[styles.bottomBar, { paddingBottom: bottomPadding }]}>
            <View style={styles.bottomTotalWrap}>
              <Text style={styles.bottomTotalLabel}>Est. Payable</Text>
              <Text style={styles.bottomTotalValue}>
                {formatMoney(preview.estimatedPayable)}
              </Text>
              {preview.coinDiscountRupees > 0 ? (
                <Badge
                  label={`Save ${formatMoney(preview.coinDiscountRupees)}`}
                  tone="success"
                  style={styles.saveBadge}
                />
              ) : null}
            </View>

            <Button
              title={
                createOrderMutation.isPending
                  ? 'Placing Order...'
                  : 'Place Order & Pay'
              }
              variant="primary"
              loading={createOrderMutation.isPending}
              disabled={createOrderMutation.isPending || isOffline}
              onPress={handlePlaceOrderPress}
              rightIcon={
                !createOrderMutation.isPending ? (
                  <ArrowRight size={16} color={colors.white} strokeWidth={2.4} />
                ) : undefined
              }
              style={styles.placeOrderBtn}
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
  authGateWrap: {
    padding: spacing.lg,
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.danger.bg,
    borderWidth: 1,
    borderColor: colors.danger.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorBannerText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.danger.text,
    flex: 1,
  },
  itemsSummaryCard: {
    overflow: 'hidden',
  },
  itemsSummaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
  },
  itemsSummaryLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  iconCircleSoft: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleAmber: {
    backgroundColor: colors.pending.bg,
    borderColor: colors.pending.border,
  },
  itemsSummaryTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.text.primary,
  },
  itemsSummarySub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text.muted,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  itemsListWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    backgroundColor: colors.slate[50],
  },
  orderLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    paddingVertical: spacing.xs,
  },
  orderLineThumb: {
    width: 42,
    height: 42,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  orderLineImg: {
    width: '100%',
    height: '100%',
  },
  orderLineInfo: {
    flex: 1,
  },
  orderLineTitle: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text.primary,
  },
  orderLineMeta: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.text.muted,
  },
  orderLinePrice: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  formCard: {
    gap: spacing.lg,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  cardHeaderText: {
    flex: 1,
  },
  cardTitle: {
    ...typography.subheading,
    color: colors.text.primary,
  },
  cardSubtitle: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: 1,
  },
  formFields: {
    gap: spacing.md,
  },
  rowFields: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  flexField: {
    flex: 1.25,
  },
  pincodeField: {
    flex: 1,
  },
  addressInput: {
    minHeight: 84,
    paddingTop: spacing.sm + 2,
  },
  coinsCard: {
    gap: spacing.md,
  },
  coinStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.slate[50],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  coinStatBox: {
    flex: 1,
    alignItems: 'center',
  },
  coinStatDivider: {
    width: 1,
    height: 30,
    backgroundColor: colors.border,
  },
  coinStatLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.text.muted,
  },
  coinStatValue: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text.primary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  coinStatAccent: {
    color: colors.brand.solid,
  },
  coinChipsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  coinChip: {
    flex: 1,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
  },
  coinChipActive: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.solid,
  },
  coinChipText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.slate[700],
  },
  coinChipTextActive: {
    color: colors.brand.solid,
  },
  noCoinsText: {
    ...typography.caption,
    color: colors.text.muted,
  },
  summaryCard: {
    gap: spacing.md,
  },
  summaryRows: {
    gap: spacing.sm + 2,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  deliveryRowLabel: {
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
  greenText: {
    color: colors.success.text,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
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
  trustBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.success.bg,
    borderWidth: 1,
    borderColor: colors.success.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  trustBannerText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.success.text,
    flex: 1,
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
    gap: 2,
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
  saveBadge: {
    paddingVertical: 1,
    paddingHorizontal: 6,
  },
  placeOrderBtn: {
    flex: 1,
    maxWidth: 220,
  },
});
