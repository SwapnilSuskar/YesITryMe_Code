import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Image } from 'expo-image';
import { Stack, router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Coins,
  Minus,
  Plus,
  Share2,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Truck,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  SkeletonBlock,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  fetchProductById,
  fetchShopConfig,
  getCategoryName,
  getDefaultPricingOption,
  getProductImages,
  getProductPrimaryImage,
  useSyncCartOwner,
  type ProductPricingOption,
} from '@/services/shopApi';
import { useCartStore } from '@/store/useCartStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  touchTarget,
  typography,
} from '@/theme/tokens';
import { formatMoney } from '@/utils/format';
import { notifySuccess, tapLight } from '@/utils/haptics';

const SCREEN_WIDTH = Dimensions.get('window').width;
const IMAGE_HEIGHT = Math.min(Math.round(SCREEN_WIDTH * 0.9), 380);
const MAX_QTY = 25;

function ProductDetailSkeleton(): React.ReactElement {
  return (
    <View style={styles.skeletonWrap}>
      <SkeletonBlock width="100%" height={IMAGE_HEIGHT} borderRadius={0} />
      <View style={styles.skeletonBody}>
        <View style={styles.skeletonRow}>
          <SkeletonBlock width={90} height={24} borderRadius={radius.full} />
          <SkeletonBlock width={76} height={24} borderRadius={radius.full} />
        </View>
        <SkeletonBlock width="90%" height={24} borderRadius={radius.sm} />
        <SkeletonBlock width="60%" height={24} borderRadius={radius.sm} />
        <SkeletonBlock width="38%" height={30} borderRadius={radius.sm} />
        <SkeletonBlock
          width="100%"
          height={86}
          borderRadius={radius.lg}
          style={{ marginTop: spacing.md }}
        />
        <SkeletonBlock width="100%" height={86} borderRadius={radius.lg} />
        <SkeletonBlock width="100%" height={110} borderRadius={radius.lg} />
      </View>
    </View>
  );
}

function HeaderCartButton(): React.ReactElement {
  const cartItems = useCartStore((state) => state.items);
  const count = useMemo(
    () => cartItems.reduce((sum, entry) => sum + (entry.quantity || 0), 0),
    [cartItems],
  );

  return (
    <Pressable
      onPress={() => {
        void tapLight();
        router.push('/shop/cart' as Href);
      }}
      accessibilityRole="button"
      accessibilityLabel={`Open cart with ${count} items`}
      hitSlop={6}
      style={({ pressed }) => [
        styles.headerCartBtn,
        pressed && styles.headerCartBtnPressed,
      ]}
    >
      <ShoppingCart size={21} color={colors.slate[800]} strokeWidth={2} />
      {count > 0 ? (
        <View style={styles.headerBadge}>
          <Text style={styles.headerBadgeText}>
            {count > 99 ? '99+' : count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export default function ProductDetailScreen(): React.ReactElement {
  useSyncCartOwner();

  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = Array.isArray(id) ? id[0] : id ?? '';
  const insets = useSafeAreaInsets();
  const isOffline = useNetworkStore((state) => state.isOffline);
  const addItem = useCartStore((state) => state.addItem);

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [selectedPackageName, setSelectedPackageName] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [justAdded, setJustAdded] = useState(false);

  const carouselRef = useRef<FlatList<string> | null>(null);
  const addedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) {
        clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const productQuery = useQuery({
    queryKey: queryKeys.shop.productById(productId),
    queryFn: () => fetchProductById(productId),
    enabled: Boolean(productId),
  });

  const configQuery = useQuery({
    queryKey: queryKeys.shop.config,
    queryFn: fetchShopConfig,
    staleTime: 5 * 60_000,
  });

  const product = productQuery.data;
  const pricingOptions = useMemo<ProductPricingOption[]>(
    () => (Array.isArray(product?.pricing) ? product.pricing : []),
    [product],
  );

  const selectedOption = useMemo<ProductPricingOption | null>(() => {
    if (pricingOptions.length === 0) return null;
    if (selectedPackageName) {
      const matched = pricingOptions.find(
        (opt) => opt.packageName === selectedPackageName,
      );
      if (matched) return matched;
    }
    return getDefaultPricingOption(pricingOptions);
  }, [pricingOptions, selectedPackageName]);

  const images = useMemo(() => getProductImages(product), [product]);
  const specEntries = useMemo(() => {
    if (!product?.specifications || typeof product.specifications !== 'object') {
      return [];
    }
    return Object.entries(product.specifications).filter(
      ([key, value]) => key.trim().length > 0 && String(value ?? '').trim().length > 0,
    );
  }, [product]);

  const flatDeliveryCharge = configQuery.data?.flatDeliveryCharge;
  const unitPrice = Number(selectedOption?.price) || 0;
  const lineEstimate = unitPrice * quantity;

  const handleCarouselScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetX = event.nativeEvent.contentOffset.x;
      const index = Math.round(offsetX / SCREEN_WIDTH);
      if (index >= 0 && index < images.length) {
        setActiveImageIndex(index);
      }
    },
    [images.length],
  );

  const handleThumbnailPress = useCallback((index: number) => {
    void tapLight();
    setActiveImageIndex(index);
    carouselRef.current?.scrollToIndex({ index, animated: true });
  }, []);

  const handleAddToCart = useCallback(() => {
    if (!product || !selectedOption) return;

    addItem(
      {
        productId: product._id,
        title: product.title,
        imageUrl: getProductPrimaryImage(product) ?? undefined,
        packageName: selectedOption.packageName,
        unitPrice: Number(selectedOption.price) || 0,
        deliveryChargePerUnit: Number(product.deliveryCharge) || 0,
      },
      quantity,
    );

    void notifySuccess();
    setJustAdded(true);
    if (addedTimerRef.current) {
      clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = setTimeout(() => {
      setJustAdded(false);
    }, 2400);
  }, [product, selectedOption, addItem, quantity]);

  const handleShare = useCallback(async () => {
    if (!product) return;
    void tapLight();
    try {
      const priceLabel = selectedOption
        ? ` — ${formatMoney(selectedOption.price)}`
        : '';
      await Share.share({
        message: `Check out ${product.title}${priceLabel} on YesITryMe!`,
      });
    } catch {
      // Ignore share cancellation
    }
  }, [product, selectedOption]);

  const bottomPadding = Math.max(insets.bottom, spacing.md);

  return (
    <Screen edges={[]} offline={isOffline} style={styles.screen}>
      <Stack.Screen
        options={{
          title: product ? getCategoryName(product.category) : 'Product Details',
          headerBackTitle: 'Shop',
          headerStyle: { backgroundColor: colors.white },
          headerTitleStyle: {
            fontFamily: fonts.semiBold,
            fontSize: 17,
            color: colors.text.primary,
          },
          headerShadowVisible: true,
          headerRight: () => <HeaderCartButton />,
        }}
      />

      {productQuery.isLoading ? (
        <ScrollView showsVerticalScrollIndicator={false}>
          <ProductDetailSkeleton />
        </ScrollView>
      ) : productQuery.isError ? (
        <ErrorState
          title="Could not load product"
          message={
            extractApiError(
              productQuery.error,
              'This product may be unavailable right now.',
            ).message
          }
          onRetry={() => void productQuery.refetch()}
        />
      ) : !product ? (
        <EmptyState
          icon={<ShoppingBag size={28} color={colors.slate[400]} strokeWidth={1.8} />}
          title="Product not found"
          description="This item may have been removed or is no longer available."
          actionLabel="Back to Shop"
          onAction={() => router.replace('/(tabs)/shop')}
        />
      ) : (
        <>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: 112 + bottomPadding },
            ]}
          >
            {/* Image Gallery */}
            <View style={styles.galleryWrap}>
              {images.length > 0 ? (
                <FlatList
                  ref={carouselRef}
                  data={images}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  keyExtractor={(uri, index) => `${uri}-${index}`}
                  onMomentumScrollEnd={handleCarouselScroll}
                  getItemLayout={(_, index) => ({
                    length: SCREEN_WIDTH,
                    offset: SCREEN_WIDTH * index,
                    index,
                  })}
                  renderItem={({ item }) => (
                    <Image
                      source={{ uri: item }}
                      style={styles.heroImage}
                      contentFit="cover"
                      transition={200}
                      cachePolicy="memory-disk"
                    />
                  )}
                />
              ) : (
                <View style={[styles.heroImage, styles.heroFallback]}>
                  <ShoppingBag
                    size={54}
                    color={colors.slate[300]}
                    strokeWidth={1.4}
                  />
                </View>
              )}

              {product.featured ? (
                <View style={styles.heroFeaturedPill}>
                  <Sparkles size={12} color={colors.white} strokeWidth={2.5} />
                  <Text style={styles.heroFeaturedText}>Featured</Text>
                </View>
              ) : null}

              <Pressable
                onPress={() => void handleShare()}
                accessibilityRole="button"
                accessibilityLabel="Share product"
                style={({ pressed }) => [
                  styles.shareButton,
                  pressed && styles.shareButtonPressed,
                ]}
              >
                <Share2 size={18} color={colors.slate[800]} strokeWidth={2} />
              </Pressable>

              {images.length > 1 ? (
                <View style={styles.dotsRow}>
                  {images.map((_, index) => (
                    <View
                      key={index}
                      style={[
                        styles.dot,
                        index === activeImageIndex && styles.dotActive,
                      ]}
                    />
                  ))}
                </View>
              ) : null}
            </View>

            {/* Thumbnail Strip */}
            {images.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbStrip}
              >
                {images.map((uri, index) => {
                  const active = index === activeImageIndex;
                  return (
                    <Pressable
                      key={`${uri}-thumb-${index}`}
                      onPress={() => handleThumbnailPress(index)}
                      style={[
                        styles.thumbWrap,
                        active && styles.thumbWrapActive,
                      ]}
                    >
                      <Image
                        source={{ uri }}
                        style={styles.thumbImage}
                        contentFit="cover"
                        transition={150}
                      />
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <View style={styles.contentWrap}>
              {/* Category + Title + Price */}
              <View style={styles.titleSection}>
                <View style={styles.badgesRow}>
                  <Badge
                    label={getCategoryName(product.category)}
                    tone="accent"
                  />
                  {product.status === 'active' ? (
                    <Badge label="In Stock" tone="success" />
                  ) : null}
                </View>

                <Text style={styles.title}>{product.title}</Text>

                {selectedOption ? (
                  <View style={styles.priceRow}>
                    <Text style={styles.priceValue}>
                      {formatMoney(selectedOption.price)}
                    </Text>
                    <Text style={styles.priceNote}>No hidden GST</Text>
                  </View>
                ) : (
                  <Text style={styles.priceUnavailable}>
                    Pricing currently unavailable
                  </Text>
                )}
              </View>

              {/* Variant Picker */}
              {pricingOptions.length > 0 ? (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>
                    {pricingOptions.length > 1
                      ? 'Choose Option'
                      : 'Selected Option'}
                  </Text>

                  <View style={styles.variantsList}>
                    {pricingOptions.map((option) => {
                      const active =
                        selectedOption?.packageName === option.packageName;
                      const features = Array.isArray(option.features)
                        ? option.features.filter((f) => f && f.trim())
                        : [];

                      return (
                        <Pressable
                          key={option._id ?? option.packageName}
                          onPress={() => {
                            void tapLight();
                            setSelectedPackageName(option.packageName);
                          }}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: active }}
                          style={({ pressed }) => [
                            styles.variantCard,
                            active && styles.variantCardActive,
                            pressed && styles.variantCardPressed,
                          ]}
                        >
                          <View style={styles.variantTopRow}>
                            <View style={styles.variantRadioWrap}>
                              <View
                                style={[
                                  styles.radioOuter,
                                  active && styles.radioOuterActive,
                                ]}
                              >
                                {active ? (
                                  <View style={styles.radioInner} />
                                ) : null}
                              </View>
                              <Text
                                style={[
                                  styles.variantName,
                                  active && styles.variantNameActive,
                                ]}
                              >
                                {option.packageName}
                              </Text>
                              {option.isPopular ? (
                                <Badge label="Popular" tone="accent" />
                              ) : null}
                            </View>

                            <Text
                              style={[
                                styles.variantPrice,
                                active && styles.variantPriceActive,
                              ]}
                            >
                              {formatMoney(option.price)}
                            </Text>
                          </View>

                          {features.length > 0 ? (
                            <View style={styles.featureList}>
                              {features.map((feat, idx) => (
                                <View key={idx} style={styles.featureItem}>
                                  <CheckCircle2
                                    size={13}
                                    color={
                                      active
                                        ? colors.brand.solid
                                        : colors.success.solid
                                    }
                                    strokeWidth={2.2}
                                  />
                                  <Text style={styles.featureText}>{feat}</Text>
                                </View>
                              ))}
                            </View>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {/* Quantity Stepper */}
              {selectedOption ? (
                <Card style={styles.qtyCard}>
                  <View>
                    <Text style={styles.qtyLabel}>Quantity</Text>
                    <Text style={styles.qtyHint}>
                      Line estimate: {formatMoney(lineEstimate)}
                    </Text>
                  </View>

                  <View style={styles.stepper}>
                    <Pressable
                      onPress={() => {
                        void tapLight();
                        setQuantity((q) => Math.max(1, q - 1));
                      }}
                      disabled={quantity <= 1}
                      accessibilityRole="button"
                      accessibilityLabel="Decrease quantity"
                      style={({ pressed }) => [
                        styles.stepperBtn,
                        quantity <= 1 && styles.stepperBtnDisabled,
                        pressed && quantity > 1 && styles.stepperBtnPressed,
                      ]}
                    >
                      <Minus
                        size={16}
                        color={
                          quantity <= 1 ? colors.slate[300] : colors.slate[800]
                        }
                        strokeWidth={2.4}
                      />
                    </Pressable>

                    <Text style={styles.stepperValue}>{quantity}</Text>

                    <Pressable
                      onPress={() => {
                        void tapLight();
                        setQuantity((q) => Math.min(MAX_QTY, q + 1));
                      }}
                      disabled={quantity >= MAX_QTY}
                      accessibilityRole="button"
                      accessibilityLabel="Increase quantity"
                      style={({ pressed }) => [
                        styles.stepperBtn,
                        quantity >= MAX_QTY && styles.stepperBtnDisabled,
                        pressed && quantity < MAX_QTY && styles.stepperBtnPressed,
                      ]}
                    >
                      <Plus
                        size={16}
                        color={
                          quantity >= MAX_QTY
                            ? colors.slate[300]
                            : colors.slate[800]
                        }
                        strokeWidth={2.4}
                      />
                    </Pressable>
                  </View>
                </Card>
              ) : null}

              {/* Delivery & Trust Card */}
              <Card variant="inset" style={styles.trustCard}>
                <View style={styles.trustRow}>
                  <View style={[styles.trustIconBox, styles.trustIconBlue]}>
                    <Truck size={17} color={colors.info.solid} strokeWidth={2} />
                  </View>
                  <View style={styles.trustRowText}>
                    <Text style={styles.trustRowTitle}>
                      {flatDeliveryCharge === undefined
                        ? 'Flat delivery per order'
                        : flatDeliveryCharge === 0
                          ? 'Free delivery on this order'
                          : `${formatMoney(flatDeliveryCharge)} flat delivery per order`}
                    </Text>
                    <Text style={styles.trustRowSub}>
                      One flat charge regardless of items or quantity
                    </Text>
                  </View>
                </View>

                <View style={styles.trustDivider} />

                <View style={styles.trustRow}>
                  <View style={[styles.trustIconBox, styles.trustIconAmber]}>
                    <Coins size={17} color={colors.pending.solid} strokeWidth={2} />
                  </View>
                  <View style={styles.trustRowText}>
                    <Text style={styles.trustRowTitle}>
                      Save up to 20% with Coins
                    </Text>
                    <Text style={styles.trustRowSub}>
                      100 coins = ₹1 off product subtotal (delivery excluded)
                    </Text>
                  </View>
                </View>

                <View style={styles.trustDivider} />

                <View style={styles.trustRow}>
                  <View style={[styles.trustIconBox, styles.trustIconGreen]}>
                    <ShieldCheck
                      size={17}
                      color={colors.success.solid}
                      strokeWidth={2}
                    />
                  </View>
                  <View style={styles.trustRowText}>
                    <Text style={styles.trustRowTitle}>
                      Server-verified totals · No hidden GST
                    </Text>
                    <Text style={styles.trustRowSub}>
                      Track every order from payment proof to confirmation
                    </Text>
                  </View>
                </View>
              </Card>

              {/* Description */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Product Details</Text>
                <Card>
                  <Text style={styles.descriptionText}>{product.description}</Text>
                </Card>
              </View>

              {/* Specifications */}
              {specEntries.length > 0 ? (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Specifications</Text>
                  <Card padded={false} style={styles.specsCard}>
                    {specEntries.map(([key, value], index) => (
                      <View
                        key={key}
                        style={[
                          styles.specRow,
                          index < specEntries.length - 1 && styles.specRowBorder,
                          index % 2 === 1 && styles.specRowAlt,
                        ]}
                      >
                        <Text style={styles.specKey}>{key}</Text>
                        <Text style={styles.specValue}>{String(value)}</Text>
                      </View>
                    ))}
                  </Card>
                </View>
              ) : null}

              {/* Tags */}
              {Array.isArray(product.tags) && product.tags.length > 0 ? (
                <View style={styles.tagsWrap}>
                  {product.tags
                    .filter((tag) => tag && tag.trim())
                    .map((tag, index) => (
                      <View key={`${tag}-${index}`} style={styles.tagPill}>
                        <Text style={styles.tagText}>#{tag.trim()}</Text>
                      </View>
                    ))}
                </View>
              ) : null}
            </View>
          </ScrollView>

          {/* Sticky Bottom Action Bar */}
          {selectedOption ? (
            <View
              style={[
                styles.bottomBar,
                { paddingBottom: bottomPadding },
              ]}
            >
              <View style={styles.bottomTotalWrap}>
                <Text style={styles.bottomTotalLabel}>
                  {quantity} × {selectedOption.packageName}
                </Text>
                <Text style={styles.bottomTotalValue}>
                  {formatMoney(lineEstimate)}
                </Text>
              </View>

              {justAdded ? (
                <View style={styles.addedActionsRow}>
                  <Button
                    title="View Cart"
                    variant="primary"
                    onPress={() => {
                      void tapLight();
                      router.push('/shop/cart' as Href);
                    }}
                    leftIcon={
                      <Check size={16} color={colors.white} strokeWidth={2.6} />
                    }
                    rightIcon={
                      <ArrowRight
                        size={16}
                        color={colors.white}
                        strokeWidth={2.4}
                      />
                    }
                    style={styles.ctaBtn}
                  />
                </View>
              ) : (
                <Button
                  title="Add to Cart"
                  variant="primary"
                  onPress={handleAddToCart}
                  leftIcon={
                    <ShoppingCart
                      size={17}
                      color={colors.white}
                      strokeWidth={2.2}
                    />
                  }
                  style={styles.ctaBtn}
                />
              )}
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.slate[50],
  },
  headerCartBtn: {
    width: touchTarget - 4,
    height: touchTarget - 4,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerCartBtnPressed: {
    backgroundColor: colors.slate[100],
  },
  headerBadge: {
    position: 'absolute',
    top: 3,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: radius.full,
    backgroundColor: colors.brand.solid,
    borderWidth: 1.5,
    borderColor: colors.white,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  skeletonWrap: {
    flex: 1,
  },
  skeletonBody: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  scrollContent: {
    flexGrow: 1,
  },
  galleryWrap: {
    width: SCREEN_WIDTH,
    height: IMAGE_HEIGHT,
    backgroundColor: colors.slate[100],
    position: 'relative',
  },
  heroImage: {
    width: SCREEN_WIDTH,
    height: IMAGE_HEIGHT,
  },
  heroFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.slate[100],
  },
  heroFeaturedPill: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.brand.solid,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.full,
    ...shadows.subtle,
  },
  heroFeaturedText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.white,
  },
  shareButton: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  shareButtonPressed: {
    opacity: 0.85,
  },
  dotsRow: {
    position: 'absolute',
    bottom: spacing.md,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  dotActive: {
    width: 20,
    backgroundColor: colors.white,
  },
  thumbStrip: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  thumbWrap: {
    width: 58,
    height: 58,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: colors.transparent,
    backgroundColor: colors.white,
  },
  thumbWrapActive: {
    borderColor: colors.brand.solid,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  contentWrap: {
    padding: spacing.lg,
    gap: spacing.xl,
  },
  titleSection: {
    gap: spacing.sm,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  title: {
    ...typography.title,
    color: colors.text.primary,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    marginTop: 2,
  },
  priceValue: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  priceNote: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.success.text,
  },
  priceUnavailable: {
    ...typography.body,
    color: colors.text.muted,
  },
  section: {
    gap: spacing.sm + 2,
  },
  sectionTitle: {
    ...typography.subheading,
    color: colors.text.primary,
  },
  variantsList: {
    gap: spacing.sm + 2,
  },
  variantCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    padding: spacing.md + 2,
    gap: spacing.sm,
    ...shadows.subtle,
  },
  variantCardActive: {
    borderColor: colors.brand.solid,
    backgroundColor: colors.brand.softBg,
  },
  variantCardPressed: {
    opacity: 0.9,
  },
  variantTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  variantRadioWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    flexWrap: 'wrap',
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.slate[300],
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  radioOuterActive: {
    borderColor: colors.brand.solid,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: radius.full,
    backgroundColor: colors.brand.solid,
  },
  variantName: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.text.primary,
  },
  variantNameActive: {
    color: colors.brand.softText,
  },
  variantPrice: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  variantPriceActive: {
    color: colors.brand.solid,
  },
  featureList: {
    marginLeft: 28,
    gap: 4,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  featureText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text.secondary,
    flex: 1,
  },
  qtyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  qtyLabel: {
    ...typography.subheading,
    color: colors.text.primary,
  },
  qtyHint: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.slate[100],
    borderRadius: radius.full,
    padding: 4,
  },
  stepperBtn: {
    width: 36,
    height: 36,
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
    elevation: 0,
    shadowOpacity: 0,
  },
  stepperValue: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text.primary,
    minWidth: 28,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  trustCard: {
    gap: spacing.md,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  trustIconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trustIconBlue: {
    backgroundColor: colors.info.bg,
  },
  trustIconAmber: {
    backgroundColor: colors.pending.bg,
  },
  trustIconGreen: {
    backgroundColor: colors.success.bg,
  },
  trustRowText: {
    flex: 1,
  },
  trustRowTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
  },
  trustRowSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text.muted,
    marginTop: 1,
  },
  trustDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  descriptionText: {
    ...typography.body,
    color: colors.text.secondary,
    lineHeight: 24,
  },
  specsCard: {
    overflow: 'hidden',
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  specRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  specRowAlt: {
    backgroundColor: colors.slate[50],
  },
  specKey: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text.muted,
    flex: 1,
  },
  specValue: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text.primary,
    flex: 1.2,
    textAlign: 'right',
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  tagPill: {
    backgroundColor: colors.slate[100],
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  tagText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text.secondary,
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
    flex: 1,
  },
  bottomTotalLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text.muted,
  },
  bottomTotalValue: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  addedActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  ctaBtn: {
    minWidth: 158,
  },
});
