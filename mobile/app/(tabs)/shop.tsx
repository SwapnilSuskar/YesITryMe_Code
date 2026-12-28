import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpDown,
  Check,
  Package,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Truck,
  X,
} from 'lucide-react-native';

import {
  BottomSheet,
  EmptyState,
  ErrorState,
  Screen,
  SkeletonBlock,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  fetchActiveCategories,
  fetchPublicProducts,
  fetchShopConfig,
  getCategoryName,
  getDefaultPricingOption,
  getLowestPricingOption,
  getProductPrimaryImage,
  useSyncCartOwner,
  type ShopCategory,
  type ShopProduct,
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
  touchTarget,
  typography,
} from '@/theme/tokens';
import { formatMoney } from '@/utils/format';
import { notifySuccess, tapLight } from '@/utils/haptics';

type SortOptionKey = 'newest' | 'title_asc' | 'title_desc' | 'featured';

interface SortOption {
  key: SortOptionKey;
  label: string;
  description: string;
  sortBy: 'createdAt' | 'title';
  sortOrder: 'asc' | 'desc';
  featured?: boolean;
}

const SORT_OPTIONS: readonly SortOption[] = [
  {
    key: 'newest',
    label: 'Newest First',
    description: 'Recently added products at the top',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  },
  {
    key: 'featured',
    label: 'Featured Picks',
    description: 'Highlighted favorites from YesITryMe',
    sortBy: 'createdAt',
    sortOrder: 'desc',
    featured: true,
  },
  {
    key: 'title_asc',
    label: 'Name: A to Z',
    description: 'Browse alphabetically',
    sortBy: 'title',
    sortOrder: 'asc',
  },
  {
    key: 'title_desc',
    label: 'Name: Z to A',
    description: 'Browse in reverse alphabetical order',
    sortBy: 'title',
    sortOrder: 'desc',
  },
];

const GRID_GAP = spacing.md;
const HORIZONTAL_PADDING = spacing.lg;
const SCREEN_WIDTH = Dimensions.get('window').width;
const CARD_WIDTH = Math.floor(
  (SCREEN_WIDTH - HORIZONTAL_PADDING * 2 - GRID_GAP) / 2,
);

function ProductSkeletonGrid(): React.ReactElement {
  return (
    <View style={styles.skeletonGrid}>
      {Array.from({ length: 6 }).map((_, index) => (
        <View key={index} style={[styles.skeletonCard, { width: CARD_WIDTH }]}>
          <SkeletonBlock
            width="100%"
            height={Math.round(CARD_WIDTH * 0.92)}
            borderRadius={0}
          />
          <View style={styles.skeletonBody}>
            <SkeletonBlock width="45%" height={10} borderRadius={radius.xs} />
            <SkeletonBlock width="88%" height={13} borderRadius={radius.xs} />
            <SkeletonBlock width="62%" height={13} borderRadius={radius.xs} />
            <View style={styles.skeletonFooter}>
              <SkeletonBlock width="44%" height={16} borderRadius={radius.xs} />
              <SkeletonBlock width={58} height={30} borderRadius={radius.full} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

interface ProductCardProps {
  product: ShopProduct;
  isJustAdded: boolean;
  onPress: () => void;
  onQuickAdd: () => void;
}

const ProductCard = React.memo(function ProductCard({
  product,
  isJustAdded,
  onPress,
  onQuickAdd,
}: ProductCardProps): React.ReactElement {
  const imageUrl = getProductPrimaryImage(product);
  const lowestOption = getLowestPricingOption(product.pricing);
  const hasMultipleVariants =
    Array.isArray(product.pricing) && product.pricing.length > 1;
  const categoryName = getCategoryName(product.category);
  const canAdd = Boolean(lowestOption);

  return (
    <View style={[styles.productCard, { width: CARD_WIDTH }]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${product.title}, ${lowestOption ? formatMoney(lowestOption.price) : 'View details'}`}
        style={({ pressed }) => [
          styles.productCardTopPressable,
          pressed && styles.productCardPressed,
        ]}
      >
        <View style={styles.imageContainer}>
          {imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.productImage}
              contentFit="cover"
              transition={200}
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.imageFallback}>
              <ShoppingBag size={28} color={colors.slate[300]} strokeWidth={1.6} />
            </View>
          )}

          {product.featured ? (
            <View style={styles.featuredBadge}>
              <Sparkles size={10} color={colors.white} strokeWidth={2.5} />
              <Text style={styles.featuredBadgeText}>Featured</Text>
            </View>
          ) : null}

          {hasMultipleVariants ? (
            <View style={styles.variantCountBadge}>
              <Text style={styles.variantCountText}>
                {product.pricing.length} options
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.cardInfo}>
          <Text style={styles.cardCategory} numberOfLines={1}>
            {categoryName}
          </Text>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {product.title}
          </Text>
        </View>
      </Pressable>

      <View style={styles.cardFooter}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`View ${product.title}, ${lowestOption ? formatMoney(lowestOption.price) : 'details'}`}
          style={({ pressed }) => [
            styles.priceWrap,
            pressed && styles.productCardPressed,
          ]}
        >
          {hasMultipleVariants ? (
            <Text style={styles.priceFrom}>From</Text>
          ) : null}
          <Text style={styles.cardPrice} numberOfLines={1}>
            {lowestOption ? formatMoney(lowestOption.price) : '—'}
          </Text>
        </Pressable>

        {canAdd ? (
          <Pressable
            onPress={onQuickAdd}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Add ${product.title} to cart`}
            style={({ pressed }) => [
              styles.addButton,
              isJustAdded && styles.addButtonSuccess,
              pressed && !isJustAdded && styles.addButtonPressed,
            ]}
          >
            {isJustAdded ? (
              <>
                <Check size={13} color={colors.white} strokeWidth={2.8} />
                <Text style={styles.addButtonTextActive}>Added</Text>
              </>
            ) : (
              <>
                <Plus size={13} color={colors.brand.solid} strokeWidth={2.6} />
                <Text style={styles.addButtonText}>Add</Text>
              </>
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

export default function ShopScreen(): React.ReactElement {
  useSyncCartOwner();

  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const addItem = useCartStore((state) => state.addItem);
  const cartItems = useCartStore((state) => state.items);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [selectedSortKey, setSelectedSortKey] = useState<SortOptionKey>('newest');
  const [sortSheetVisible, setSortSheetVisible] = useState(false);
  const [addedFeedbackId, setAddedFeedbackId] = useState<string | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const activeSort = useMemo(
    () =>
      SORT_OPTIONS.find((option) => option.key === selectedSortKey) ??
      SORT_OPTIONS[0],
    [selectedSortKey],
  );

  const totalCartCount = useMemo(
    () => cartItems.reduce((sum, entry) => sum + (entry.quantity || 0), 0),
    [cartItems],
  );

  const cartSubtotal = useMemo(
    () =>
      cartItems.reduce(
        (sum, entry) =>
          sum + (Number(entry.unitPrice) || 0) * (entry.quantity || 0),
        0,
      ),
    [cartItems],
  );

  const categoriesQuery = useQuery({
    queryKey: queryKeys.shop.categories,
    queryFn: fetchActiveCategories,
    staleTime: 5 * 60_000,
  });

  const configQuery = useQuery({
    queryKey: queryKeys.shop.config,
    queryFn: fetchShopConfig,
    staleTime: 5 * 60_000,
  });

  const productFilterKey = useMemo(
    () => ({
      category: selectedCategoryId || undefined,
      search: debouncedSearch || undefined,
      sortBy: activeSort.sortBy,
      sortOrder: activeSort.sortOrder,
      featured: activeSort.featured,
    }),
    [selectedCategoryId, debouncedSearch, activeSort],
  );

  const productsQuery = useInfiniteQuery({
    queryKey: queryKeys.shop.products(productFilterKey),
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      fetchPublicProducts({
        page: pageParam,
        limit: 12,
        category: selectedCategoryId || undefined,
        search: debouncedSearch || undefined,
        sortBy: activeSort.sortBy,
        sortOrder: activeSort.sortOrder,
        featured: activeSort.featured,
      }),
    getNextPageParam: (lastPage) => {
      const { currentPage, totalPages } = lastPage.pagination;
      return currentPage < totalPages ? currentPage + 1 : undefined;
    },
  });

  const products = useMemo(() => {
    const pages = productsQuery.data?.pages ?? [];
    const seen = new Set<string>();
    const list: ShopProduct[] = [];
    for (const page of pages) {
      for (const product of page.data) {
        if (!seen.has(product._id)) {
          seen.add(product._id);
          list.push(product);
        }
      }
    }
    return list;
  }, [productsQuery.data]);

  const totalItemsCount =
    productsQuery.data?.pages?.[0]?.pagination?.totalItems ?? products.length;

  const categories = useMemo<ShopCategory[]>(
    () => categoriesQuery.data ?? [],
    [categoriesQuery.data],
  );
  const flatDeliveryCharge = configQuery.data?.flatDeliveryCharge;

  const handleRefresh = useCallback(() => {
    void Promise.all([
      categoriesQuery.refetch(),
      configQuery.refetch(),
      productsQuery.refetch(),
    ]);
  }, [categoriesQuery, configQuery, productsQuery]);

  const handleQuickAdd = useCallback(
    (product: ShopProduct) => {
      const option = getDefaultPricingOption(product.pricing);
      if (!option) {
        router.push(`/shop/product/${product._id}` as Href);
        return;
      }

      addItem(
        {
          productId: product._id,
          title: product.title,
          imageUrl: getProductPrimaryImage(product) ?? undefined,
          packageName: option.packageName,
          unitPrice: Number(option.price) || 0,
          deliveryChargePerUnit: Number(product.deliveryCharge) || 0,
        },
        1,
      );

      void notifySuccess();
      setAddedFeedbackId(product._id);
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
      feedbackTimerRef.current = setTimeout(() => {
        setAddedFeedbackId((curr) => (curr === product._id ? null : curr));
      }, 1200);
    },
    [addItem],
  );

  const handleClearFilters = useCallback(() => {
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedCategoryId('');
    setSelectedSortKey('newest');
  }, []);

  const handleOrdersPress = useCallback(() => {
    void tapLight();
    if (!isAuthenticated) {
      router.push('/(auth)/login');
      return;
    }
    router.push('/shop/orders' as Href);
  }, [isAuthenticated]);

  const handleCartPress = useCallback(() => {
    void tapLight();
    router.push('/shop/cart' as Href);
  }, []);

  const hasActiveFilters = Boolean(
    debouncedSearch || selectedCategoryId || selectedSortKey !== 'newest',
  );

  const renderHeader = useCallback(
    () => (
      <View style={styles.listHeader}>
        {/* Search + Quick Actions */}
        <View style={styles.searchSection}>
          <View style={styles.searchBar}>
            <Search size={18} color={colors.slate[400]} strokeWidth={2} />
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder="Search physical products..."
              placeholderTextColor={colors.slate[400]}
              returnKeyType="search"
              autoCorrect={false}
              style={styles.searchInput}
              accessibilityLabel="Search products"
            />
            {searchInput.length > 0 ? (
              <Pressable
                onPress={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                style={styles.clearSearchBtn}
              >
                <X size={16} color={colors.slate[500]} strokeWidth={2.2} />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.quickNavRow}>
            <Pressable
              onPress={handleOrdersPress}
              accessibilityRole="button"
              accessibilityLabel="My Orders"
              style={({ pressed }) => [
                styles.quickNavPill,
                pressed && styles.quickNavPillPressed,
              ]}
            >
              <Package size={15} color={colors.slate[700]} strokeWidth={2} />
              <Text style={styles.quickNavText}>My Orders</Text>
            </Pressable>

            <Pressable
              onPress={handleCartPress}
              accessibilityRole="button"
              accessibilityLabel={`Cart with ${totalCartCount} items`}
              style={({ pressed }) => [
                styles.quickNavPill,
                totalCartCount > 0 && styles.quickNavPillActive,
                pressed && styles.quickNavPillPressed,
              ]}
            >
              <ShoppingCart
                size={15}
                color={totalCartCount > 0 ? colors.brand.solid : colors.slate[700]}
                strokeWidth={2}
              />
              <Text
                style={[
                  styles.quickNavText,
                  totalCartCount > 0 && styles.quickNavTextActive,
                ]}
              >
                {totalCartCount > 0 ? `Cart (${totalCartCount})` : 'Cart'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Trust Strip */}
        <View style={styles.trustStrip}>
          <View style={styles.trustItem}>
            <ShieldCheck size={14} color={colors.success.solid} strokeWidth={2.2} />
            <Text style={styles.trustText}>Server-verified totals</Text>
          </View>
          <View style={styles.trustDot} />
          <View style={styles.trustItem}>
            <Sparkles size={13} color={colors.brand.accent} strokeWidth={2.2} />
            <Text style={styles.trustText}>No hidden GST</Text>
          </View>
          <View style={styles.trustDot} />
          <View style={styles.trustItem}>
            <Truck size={14} color={colors.info.solid} strokeWidth={2.2} />
            <Text style={styles.trustText}>
              {flatDeliveryCharge === undefined
                ? 'Track every order'
                : flatDeliveryCharge === 0
                  ? 'Free delivery'
                  : `${formatMoney(flatDeliveryCharge)} flat delivery`}
            </Text>
          </View>
        </View>

        {/* Category Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}
        >
          <Pressable
            onPress={() => {
              void tapLight();
              setSelectedCategoryId('');
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: selectedCategoryId === '' }}
            style={({ pressed }) => [
              styles.categoryChip,
              selectedCategoryId === '' && styles.categoryChipActive,
              pressed && styles.categoryChipPressed,
            ]}
          >
            <Text
              style={[
                styles.categoryChipText,
                selectedCategoryId === '' && styles.categoryChipTextActive,
              ]}
            >
              All Products
            </Text>
          </Pressable>

          {categories.map((category) => {
            const active = selectedCategoryId === category._id;
            return (
              <Pressable
                key={category._id}
                onPress={() => {
                  void tapLight();
                  setSelectedCategoryId(active ? '' : category._id);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.categoryChip,
                  active && styles.categoryChipActive,
                  pressed && styles.categoryChipPressed,
                ]}
              >
                <Text
                  style={[
                    styles.categoryChipText,
                    active && styles.categoryChipTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {category.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Results Count & Sort Bar */}
        <View style={styles.resultsBar}>
          <Text style={styles.resultsCount}>
            {productsQuery.isLoading
              ? 'Loading catalog...'
              : `${totalItemsCount} ${totalItemsCount === 1 ? 'product' : 'products'}`}
          </Text>

          <Pressable
            onPress={() => {
              void tapLight();
              setSortSheetVisible(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Sort products, currently ${activeSort.label}`}
            style={({ pressed }) => [
              styles.sortButton,
              pressed && styles.sortButtonPressed,
            ]}
          >
            <ArrowUpDown size={14} color={colors.slate[700]} strokeWidth={2.2} />
            <Text style={styles.sortButtonText}>{activeSort.label}</Text>
          </Pressable>
        </View>

        {productsQuery.isLoading ? <ProductSkeletonGrid /> : null}
      </View>
    ),
    [
      searchInput,
      handleOrdersPress,
      handleCartPress,
      totalCartCount,
      flatDeliveryCharge,
      selectedCategoryId,
      categories,
      productsQuery.isLoading,
      totalItemsCount,
      activeSort.label,
    ],
  );

  const renderFooter = useCallback(() => {
    if (productsQuery.isFetchingNextPage) {
      return (
        <View style={styles.footerLoader}>
          <ActivityIndicator size="small" color={colors.brand.solid} />
          <Text style={styles.footerLoaderText}>Loading more products...</Text>
        </View>
      );
    }
    return null;
  }, [productsQuery.isFetchingNextPage]);

  const renderEmpty = useCallback(() => {
    if (productsQuery.isLoading) {
      return null;
    }

    if (productsQuery.isError) {
      const info = extractApiError(
        productsQuery.error,
        'Unable to load products right now.',
      );
      return (
        <ErrorState
          title="Could not load shop"
          message={info.message}
          onRetry={() => void productsQuery.refetch()}
          style={styles.stateWrap}
        />
      );
    }

    return (
      <EmptyState
        icon={<ShoppingBag size={26} color={colors.slate[400]} strokeWidth={1.8} />}
        title={hasActiveFilters ? 'No matching products' : 'Shop catalog is updating'}
        description={
          hasActiveFilters
            ? 'Try adjusting your search keywords, category, or sort filter.'
            : 'Check back soon for new physical products.'
        }
        actionLabel={hasActiveFilters ? 'Reset Filters' : 'Refresh'}
        onAction={hasActiveFilters ? handleClearFilters : handleRefresh}
        style={styles.stateWrap}
      />
    );
  }, [
    productsQuery,
    hasActiveFilters,
    handleClearFilters,
    handleRefresh,
  ]);

  const handleEndReached = useCallback(() => {
    if (productsQuery.hasNextPage && !productsQuery.isFetchingNextPage) {
      void productsQuery.fetchNextPage();
    }
  }, [productsQuery]);

  return (
    <Screen edges={[]} offline={isOffline} style={styles.screen}>
      <FlatList
        data={productsQuery.isLoading || productsQuery.isError ? [] : products}
        keyExtractor={(item) => item._id}
        numColumns={2}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={[
          styles.listContent,
          totalCartCount > 0 && styles.listContentWithFloatingBar,
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={renderFooter}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl
            refreshing={productsQuery.isRefetching && !productsQuery.isFetchingNextPage}
            onRefresh={handleRefresh}
            colors={[colors.brand.solid]}
            tintColor={colors.brand.solid}
          />
        }
        renderItem={({ item }) => (
          <ProductCard
            product={item}
            isJustAdded={addedFeedbackId === item._id}
            onPress={() => {
              void tapLight();
              router.push(`/shop/product/${item._id}` as Href);
            }}
            onQuickAdd={() => handleQuickAdd(item)}
          />
        )}
      />

      {/* Floating Bottom Cart Bar */}
      {totalCartCount > 0 ? (
        <View style={styles.floatingBarContainer} pointerEvents="box-none">
          <Pressable
            onPress={handleCartPress}
            accessibilityRole="button"
            accessibilityLabel={`View cart, ${totalCartCount} items, ${formatMoney(cartSubtotal)}`}
            style={({ pressed }) => [
              styles.floatingBar,
              pressed && styles.floatingBarPressed,
            ]}
          >
            <View style={styles.floatingBarLeft}>
              <View style={styles.floatingCountPill}>
                <ShoppingCart size={15} color={colors.white} strokeWidth={2.2} />
                <Text style={styles.floatingCountText}>{totalCartCount}</Text>
              </View>
              <View>
                <Text style={styles.floatingTitle}>
                  View Cart · {totalCartCount}{' '}
                  {totalCartCount === 1 ? 'item' : 'items'} ·{' '}
                  {formatMoney(cartSubtotal)}
                </Text>
                <Text style={styles.floatingSubtitle}>
                  No hidden GST · Server-verified totals
                </Text>
              </View>
            </View>

            <View style={styles.floatingArrowWrap}>
              <ArrowRight size={18} color={colors.white} strokeWidth={2.5} />
            </View>
          </Pressable>
        </View>
      ) : null}

      {/* Sort Bottom Sheet */}
      <BottomSheet
        visible={sortSheetVisible}
        onClose={() => setSortSheetVisible(false)}
        title="Sort Products"
        subtitle="Choose how you want to browse the catalog"
      >
        <View style={styles.sortSheetList}>
          {SORT_OPTIONS.map((option) => {
            const active = selectedSortKey === option.key;
            return (
              <Pressable
                key={option.key}
                onPress={() => {
                  void tapLight();
                  setSelectedSortKey(option.key);
                  setSortSheetVisible(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.sortSheetRow,
                  active && styles.sortSheetRowActive,
                  pressed && styles.sortSheetRowPressed,
                ]}
              >
                <View style={styles.sortSheetText}>
                  <Text
                    style={[
                      styles.sortSheetLabel,
                      active && styles.sortSheetLabelActive,
                    ]}
                  >
                    {option.label}
                  </Text>
                  <Text style={styles.sortSheetDesc}>{option.description}</Text>
                </View>

                {active ? (
                  <View style={styles.sortCheckWrap}>
                    <Check size={15} color={colors.white} strokeWidth={2.6} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.slate[50],
  },
  listContent: {
    paddingBottom: spacing.xxl,
    flexGrow: 1,
  },
  listContentWithFloatingBar: {
    paddingBottom: 100,
  },
  listHeader: {
    paddingTop: spacing.md,
  },
  searchSection: {
    paddingHorizontal: HORIZONTAL_PADDING,
    gap: spacing.sm + 2,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    minHeight: touchTarget,
    gap: spacing.sm,
    ...shadows.subtle,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text.primary,
    paddingVertical: spacing.sm,
  },
  clearSearchBtn: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.slate[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickNavRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickNavPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    ...shadows.subtle,
  },
  quickNavPillActive: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.softBorder,
  },
  quickNavPillPressed: {
    opacity: 0.85,
  },
  quickNavText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.slate[700],
  },
  quickNavTextActive: {
    color: colors.brand.solid,
  },
  trustStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    marginHorizontal: HORIZONTAL_PADDING,
    marginTop: spacing.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  trustItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  trustText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.text.secondary,
  },
  trustDot: {
    width: 3,
    height: 3,
    borderRadius: radius.full,
    backgroundColor: colors.slate[300],
  },
  categoryScroll: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
    gap: spacing.sm,
  },
  categoryChip: {
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  categoryChipActive: {
    backgroundColor: colors.brand.solid,
    borderColor: colors.brand.solid,
  },
  categoryChipPressed: {
    opacity: 0.85,
  },
  categoryChipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.slate[700],
  },
  categoryChipTextActive: {
    color: colors.white,
    fontFamily: fonts.semiBold,
  },
  resultsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm + 2,
  },
  resultsCount: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text.muted,
    fontVariant: ['tabular-nums'],
  },
  sortButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.full,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sortButtonPressed: {
    backgroundColor: colors.slate[100],
  },
  sortButtonText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.slate[700],
  },
  columnWrapper: {
    paddingHorizontal: HORIZONTAL_PADDING,
    gap: GRID_GAP,
    marginBottom: GRID_GAP,
  },
  productCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadows.card,
  },
  productCardTopPressable: {
    flex: 1,
  },
  productCardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  imageContainer: {
    width: '100%',
    height: Math.round(CARD_WIDTH * 0.92),
    backgroundColor: colors.slate[100],
    position: 'relative',
  },
  productImage: {
    width: '100%',
    height: '100%',
  },
  imageFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.slate[100],
  },
  featuredBadge: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.brand.solid,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  featuredBadgeText: {
    fontFamily: fonts.semiBold,
    fontSize: 10,
    color: colors.white,
    letterSpacing: 0.2,
  },
  variantCountBadge: {
    position: 'absolute',
    bottom: spacing.sm,
    right: spacing.sm,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  variantCountText: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: colors.white,
  },
  cardInfo: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.xs,
  },
  cardCategory: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.text.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  cardTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text.primary,
    minHeight: 38,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  priceWrap: {
    flex: 1,
  },
  priceFrom: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.text.muted,
    lineHeight: 12,
  },
  cardPrice: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.accent,
  },
  addButtonPressed: {
    backgroundColor: '#FFE8DC',
  },
  addButtonSuccess: {
    backgroundColor: colors.success.solid,
    borderColor: colors.success.solid,
  },
  addButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.brand.solid,
  },
  addButtonTextActive: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.white,
  },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: HORIZONTAL_PADDING,
    gap: GRID_GAP,
  },
  skeletonCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  skeletonBody: {
    padding: spacing.md,
    gap: spacing.xs + 2,
  },
  skeletonFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  footerLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
  footerLoaderText: {
    ...typography.caption,
    color: colors.text.muted,
  },
  stateWrap: {
    paddingVertical: spacing.xxxl + spacing.lg,
  },
  floatingBarContainer: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.md,
  },
  floatingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.brand.solid,
    borderRadius: radius.xl,
    paddingVertical: spacing.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.lg,
    ...shadows.floating,
  },
  floatingBarPressed: {
    backgroundColor: colors.brand.solidPressed,
  },
  floatingBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  floatingCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  floatingCountText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  floatingTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  floatingSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.85)',
    marginTop: 1,
  },
  floatingArrowWrap: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sortSheetList: {
    gap: spacing.sm,
  },
  sortSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  sortSheetRowActive: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.accent,
  },
  sortSheetRowPressed: {
    opacity: 0.9,
  },
  sortSheetText: {
    flex: 1,
    paddingRight: spacing.md,
  },
  sortSheetLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.text.primary,
  },
  sortSheetLabelActive: {
    color: colors.brand.solid,
  },
  sortSheetDesc: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text.muted,
    marginTop: 2,
  },
  sortCheckWrap: {
    width: 24,
    height: 24,
    borderRadius: radius.full,
    backgroundColor: colors.brand.solid,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
