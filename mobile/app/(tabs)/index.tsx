import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import {
  ArrowRight,
  Award,
  ChevronRight,
  Gift,
  Headphones,
  Layers,
  ListChecks,
  Quote,
  RefreshCw,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react-native';

import {
  EarningLineChart,
  GroupedBarChart,
  PeriodChipRow,
  getEarningsPeriodShortLabel,
  getEarningsPeriodTitle,
  type EarningChartSeriesPoint,
} from '@/components/DashboardCharts';
import {
  Badge,
  Button,
  Card,
  GradientHeroCard,
  Screen,
  SectionHeader,
  SkeletonBlock,
  SkeletonCard,
} from '@/components/ui';
import {
  getActiveGalleryImages,
  getActiveMotivationQuotes,
  getDownlineStats,
  getFeaturedProducts,
  getMlmLevel,
  getPackageCommissionSummary,
  getPackageCommissionTransactions,
  getPayoutBalance,
  getPayoutHistory,
  getReferralStats7Days,
  getSpecialIncome,
  getSuperPackageCommissionSummary,
  getSuperPackageDownlineStats,
  getTopPerformers,
  getUserFunds,
  type DailyStatPoint,
  type DownlinePeriod,
  type GalleryImage,
  type MotivationQuote,
  type PublicProduct,
  type TopPerformer,
} from '@/services/homeApi';
import { queryKeys } from '@/services/queries';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  statusTone,
  touchTarget,
  typography,
} from '@/theme/tokens';
import { formatMoney } from '@/utils/format';
import { tapLight } from '@/utils/haptics';

function navigateTo(path: string): void {
  void tapLight();
  router.push(path as Href);
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return 'YM';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatMemberStatus(status?: string): string {
  switch (status) {
    case 'kyc_verified':
      return 'KYC Verified';
    case 'active':
      return 'Active';
    case 'blocked':
      return 'Blocked';
    case 'free':
    default:
      return 'Free Member';
  }
}

function getProductImageUrl(product: PublicProduct): string | null {
  const images = product.images;
  if (!Array.isArray(images) || images.length === 0) {
    return null;
  }
  const primary = images.find((img) => img.isPrimary && img.url);
  return primary?.url ?? images[0]?.url ?? null;
}

function getProductPrice(product: PublicProduct): {
  price: number;
  currency: string;
} | null {
  if (!Array.isArray(product.pricing) || product.pricing.length === 0) {
    return null;
  }
  const sorted = [...product.pricing].sort(
    (a, b) => (Number(a.price) || 0) - (Number(b.price) || 0),
  );
  const first = sorted[0];
  return {
    price: Number(first.price) || 0,
    currency: first.currency || 'INR',
  };
}

function getCategoryName(product: PublicProduct): string | null {
  if (!product.category) {
    return null;
  }
  if (typeof product.category === 'string') {
    return product.category;
  }
  return product.category.name ?? null;
}

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function InlineRetryNotice({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}): React.ReactElement {
  return (
    <Card variant="inset" style={styles.inlineRetryCard}>
      <Text style={styles.inlineRetryText}>{message}</Text>
      <Pressable
        onPress={() => {
          void tapLight();
          onRetry();
        }}
        accessibilityRole="button"
        accessibilityLabel="Retry loading section"
        style={({ pressed }) => [
          styles.inlineRetryButton,
          pressed && styles.pressedSoft,
        ]}
      >
        <RefreshCw size={14} color={colors.brand.solid} strokeWidth={2.2} />
        <Text style={styles.inlineRetryButtonText}>Retry</Text>
      </Pressable>
    </Card>
  );
}

function FeaturedProductsSection({
  products,
  isLoading,
  isError,
  onRetry,
}: {
  products: PublicProduct[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}): React.ReactElement {
  return (
    <View style={styles.sectionBlock}>
      <SectionHeader
        eyebrow="Curated Picks"
        title="Featured Products"
        actionLabel="View All"
        onAction={() => navigateTo('/(tabs)/shop')}
      />

      {isLoading ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalScrollContent}
        >
          {[0, 1, 2].map((idx) => (
            <View key={idx} style={styles.productCardSkeleton}>
              <SkeletonBlock height={124} borderRadius={radius.md} />
              <SkeletonBlock width="80%" height={13} style={{ marginTop: spacing.sm }} />
              <SkeletonBlock width="45%" height={16} style={{ marginTop: spacing.xs }} />
            </View>
          ))}
        </ScrollView>
      ) : isError ? (
        <InlineRetryNotice
          message="Unable to load featured products right now."
          onRetry={onRetry}
        />
      ) : products.length === 0 ? (
        <Card variant="inset" style={styles.emptySectionCard}>
          <Text style={styles.emptySectionText}>
            No products are currently featured. Browse our shop to see what is available.
          </Text>
          <Button
            title="Open Shop"
            variant="outline"
            size="sm"
            onPress={() => navigateTo('/(tabs)/shop')}
          />
        </Card>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalScrollContent}
        >
          {products.map((product) => {
            const imgUrl = getProductImageUrl(product);
            const priceInfo = getProductPrice(product);
            const category = getCategoryName(product);

            return (
              <Pressable
                key={product._id}
                onPress={() => navigateTo(`/shop/product/${product._id}`)}
                accessibilityRole="button"
                accessibilityLabel={product.title}
                style={({ pressed }) => [
                  styles.productCard,
                  pressed && styles.cardPressed,
                ]}
              >
                <View style={styles.productImageWrap}>
                  {imgUrl ? (
                    <Image
                      source={{ uri: imgUrl }}
                      style={styles.productImage}
                      contentFit="cover"
                      transition={200}
                    />
                  ) : (
                    <View style={styles.productImagePlaceholder}>
                      <ShoppingBag
                        size={26}
                        color={colors.slate[400]}
                        strokeWidth={1.6}
                      />
                    </View>
                  )}
                  {product.featured ? (
                    <View style={styles.featuredTag}>
                      <Text style={styles.featuredTagText}>Featured</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.productMeta}>
                  {category ? (
                    <Text numberOfLines={1} style={styles.productCategory}>
                      {category}
                    </Text>
                  ) : null}
                  <Text numberOfLines={2} style={styles.productTitle}>
                    {product.title}
                  </Text>
                  {priceInfo ? (
                    <Text style={styles.productPrice}>
                      {formatMoney(priceInfo.price, priceInfo.currency)}
                    </Text>
                  ) : (
                    <Text style={styles.productPriceMuted}>View details</Text>
                  )}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

function DailyQuoteSection({
  quotes,
}: {
  quotes: MotivationQuote[];
}): React.ReactElement | null {
  if (quotes.length === 0) {
    return null;
  }

  return (
    <View style={styles.sectionBlock}>
      <SectionHeader eyebrow="Inspiration" title="Daily Note" />
      <ScrollView
        horizontal={quotes.length > 1}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={
          quotes.length > 1 ? styles.horizontalScrollContent : undefined
        }
      >
        {quotes.map((item, idx) => (
          <Card
            key={item._id ?? idx}
            variant="accent"
            style={[
              styles.quoteCard,
              quotes.length > 1 && styles.quoteCardHorizontal,
            ]}
          >
            {item.imageUrl ? (
              <Image
                source={{ uri: item.imageUrl }}
                style={styles.quoteImage}
                contentFit="cover"
                transition={200}
              />
            ) : null}

            {item.quote ? (
              <View style={styles.quoteBody}>
                <View style={styles.quoteIconWrap}>
                  <Quote size={16} color={colors.brand.solid} strokeWidth={2.2} />
                </View>
                <Text style={styles.quoteText}>{item.quote}</Text>
              </View>
            ) : null}

            {item.author || item.category ? (
              <View style={styles.quoteFooter}>
                <Text numberOfLines={1} style={styles.quoteAuthor}>
                  {item.author ? `— ${item.author}` : ''}
                </Text>
                {item.category ? (
                  <Badge
                    label={item.category}
                    tone="accent"
                    style={styles.quoteCategoryBadge}
                  />
                ) : null}
              </View>
            ) : null}
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}

function GallerySection({
  images,
}: {
  images: GalleryImage[];
}): React.ReactElement | null {
  if (images.length === 0) {
    return null;
  }

  return (
    <View style={styles.sectionBlock}>
      <SectionHeader eyebrow="Community" title="Gallery Highlights" />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.horizontalScrollContent}
      >
        {images.map((img, idx) => (
          <View key={img._id ?? idx} style={styles.galleryCard}>
            <Image
              source={{ uri: img.imageUrl }}
              style={styles.galleryImage}
              contentFit="cover"
              transition={200}
            />
            {img.title || img.category ? (
              <View style={styles.galleryCaption}>
                {img.title ? (
                  <Text numberOfLines={1} style={styles.galleryTitle}>
                    {img.title}
                  </Text>
                ) : null}
                {img.category ? (
                  <Text numberOfLines={1} style={styles.galleryCategory}>
                    {img.category.charAt(0).toUpperCase() + img.category.slice(1)}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function TopPerformersSection({
  performers,
  isLoading,
}: {
  performers: TopPerformer[];
  isLoading: boolean;
}): React.ReactElement | null {
  if (isLoading) {
    return (
      <View style={styles.sectionBlock}>
        <SectionHeader eyebrow="Community" title="Top Active Members" />
        <SkeletonCard lines={3} showAvatar={false} showHeaderBadge={false} />
      </View>
    );
  }

  if (performers.length === 0) {
    return null;
  }

  const preview = performers.slice(0, 5);

  return (
    <View style={styles.sectionBlock}>
      <SectionHeader
        eyebrow="Community Highlights"
        title="Top Active Members"
        actionLabel="Leaderboard"
        onAction={() => navigateTo('/earn/leaderboard')}
      />
      <Card padded={false} style={styles.performersCard}>
        {preview.map((member, index) => {
          const isLast = index === preview.length - 1;
          const displayAmount =
            member.computedTotal > 0 ? member.computedTotal : member.totalEarned;
          return (
            <Pressable
              key={member.userId || index}
              onPress={() => navigateTo('/earn/leaderboard')}
              accessibilityRole="button"
              accessibilityLabel={`Rank ${index + 1}, ${member.name}`}
              style={({ pressed }) => [
                styles.performerRow,
                !isLast && styles.performerRowBorder,
                pressed && styles.pressedSoft,
              ]}
            >
              <View
                style={[
                  styles.rankBadge,
                  index === 0 && styles.rankBadgeGold,
                  index === 1 && styles.rankBadgeSilver,
                  index === 2 && styles.rankBadgeBronze,
                ]}
              >
                <Text
                  style={[
                    styles.rankText,
                    index < 3 && styles.rankTextTop,
                  ]}
                >
                  {index + 1}
                </Text>
              </View>

              {member.imageUrl ? (
                <Image
                  source={{ uri: member.imageUrl }}
                  style={styles.performerAvatar}
                  contentFit="cover"
                />
              ) : (
                <View style={styles.performerAvatarFallback}>
                  <Text style={styles.performerInitials}>
                    {getInitials(member.name)}
                  </Text>
                </View>
              )}

              <View style={styles.performerInfo}>
                <Text numberOfLines={1} style={styles.performerName}>
                  {member.name}
                </Text>
                <Text numberOfLines={1} style={styles.performerId}>
                  {member.userId}
                </Text>
              </View>

              <Text style={styles.performerAmount}>
                {formatMoney(displayAmount)}
              </Text>
            </Pressable>
          );
        })}

        <View style={styles.complianceNote}>
          <Text style={styles.complianceNoteText}>
            Figures reflect recorded historical activity. Individual results vary.
          </Text>
        </View>
      </Card>
    </View>
  );
}

export default function HomeScreen(): React.ReactElement {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const [downlinePeriod, setDownlinePeriod] = useState<DownlinePeriod>('7days');
  const [superDownlinePeriod, setSuperDownlinePeriod] =
    useState<DownlinePeriod>('7days');
  const [earningsPeriod, setEarningsPeriod] = useState<DownlinePeriod>('month');
  const [refreshing, setRefreshing] = useState(false);

  const userId = user?.userId ?? '';
  const signedIn = isAuthenticated && Boolean(user);

  // Public queries (always enabled for both guest and signed-in)
  const productsQuery = useQuery({
    queryKey: queryKeys.shop.products({ featured: true, limit: 6 }),
    queryFn: () => getFeaturedProducts(6),
    staleTime: 60_000,
  });

  const quotesQuery = useQuery({
    queryKey: queryKeys.dashboard.motivationQuote,
    queryFn: getActiveMotivationQuotes,
    staleTime: 5 * 60_000,
  });

  const galleryQuery = useQuery({
    queryKey: queryKeys.dashboard.galleryImages,
    queryFn: getActiveGalleryImages,
    staleTime: 5 * 60_000,
  });

  const topPerformersQuery = useQuery({
    queryKey: queryKeys.dashboard.topPerformers,
    queryFn: getTopPerformers,
    staleTime: 2 * 60_000,
  });

  // Signed-in member queries
  const payoutBalanceQuery = useQuery({
    queryKey: queryKeys.wallet.balance,
    queryFn: getPayoutBalance,
    enabled: signedIn,
    staleTime: 30_000,
  });

  const payoutHistoryQuery = useQuery({
    queryKey: queryKeys.payouts.history({ limit: 10 }),
    queryFn: () => getPayoutHistory(10),
    enabled: signedIn,
    staleTime: 60_000,
  });

  const packageSummaryQuery = useQuery({
    queryKey: queryKeys.dashboard.packageSummary,
    queryFn: getPackageCommissionSummary,
    enabled: signedIn,
    staleTime: 30_000,
  });

  const superSummaryQuery = useQuery({
    queryKey: queryKeys.dashboard.superPackageSummary,
    queryFn: getSuperPackageCommissionSummary,
    enabled: signedIn,
    staleTime: 30_000,
  });

  const fundsQuery = useQuery({
    queryKey: queryKeys.wallet.funds(userId),
    queryFn: () => getUserFunds(userId),
    enabled: signedIn && Boolean(userId),
    staleTime: 60_000,
  });

  const specialIncomeQuery = useQuery({
    queryKey: queryKeys.wallet.specialIncome(userId),
    queryFn: () => getSpecialIncome(userId),
    enabled: signedIn && Boolean(userId),
    staleTime: 60_000,
  });

  const mlmLevelQuery = useQuery({
    queryKey: queryKeys.dashboard.mlmLevel,
    queryFn: getMlmLevel,
    enabled: signedIn,
    staleTime: 60_000,
  });

  const referralStatsQuery = useQuery({
    queryKey: queryKeys.dashboard.referralStats7Days,
    queryFn: getReferralStats7Days,
    enabled: signedIn,
    staleTime: 60_000,
  });

  const downlineStatsQuery = useQuery({
    queryKey: [...queryKeys.dashboard.downlineStats7Days, downlinePeriod],
    queryFn: () => getDownlineStats(downlinePeriod),
    enabled: signedIn,
    staleTime: 60_000,
  });

  const superDownlineStatsQuery = useQuery({
    queryKey: [
      ...queryKeys.dashboard.superDownlineStats7Days,
      superDownlinePeriod,
    ],
    queryFn: () => getSuperPackageDownlineStats(superDownlinePeriod),
    enabled: signedIn,
    staleTime: 60_000,
  });

  const commissionTransactionsQuery = useQuery({
    queryKey: queryKeys.dashboard.packageCommissionTransactions(earningsPeriod),
    queryFn: () => getPackageCommissionTransactions(earningsPeriod, 1000),
    enabled: signedIn,
    staleTime: 60_000,
  });

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.dashboard.all,
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.shop.products({ featured: true, limit: 6 }),
      });
      if (signedIn) {
        await Promise.allSettled([
          payoutBalanceQuery.refetch(),
          payoutHistoryQuery.refetch(),
          packageSummaryQuery.refetch(),
          superSummaryQuery.refetch(),
          fundsQuery.refetch(),
          specialIncomeQuery.refetch(),
          mlmLevelQuery.refetch(),
          referralStatsQuery.refetch(),
          downlineStatsQuery.refetch(),
          superDownlineStatsQuery.refetch(),
          commissionTransactionsQuery.refetch(),
        ]);
      } else {
        await Promise.allSettled([
          productsQuery.refetch(),
          quotesQuery.refetch(),
          galleryQuery.refetch(),
          topPerformersQuery.refetch(),
        ]);
      }
    } finally {
      setRefreshing(false);
    }
  }, [
    commissionTransactionsQuery,
    downlineStatsQuery,
    fundsQuery,
    galleryQuery,
    mlmLevelQuery,
    packageSummaryQuery,
    payoutBalanceQuery,
    payoutHistoryQuery,
    productsQuery,
    queryClient,
    quotesQuery,
    referralStatsQuery,
    signedIn,
    specialIncomeQuery,
    superDownlineStatsQuery,
    superSummaryQuery,
    topPerformersQuery,
  ]);

  const fundsAndSpecialTotal = useMemo(() => {
    const fundsTotal = fundsQuery.data?.totalFunds ?? 0;
    const special = specialIncomeQuery.data;
    const specialTotal = special
      ? special.leaderShipFund + special.royaltyIncome + special.rewardIncome
      : 0;
    return fundsTotal + specialTotal;
  }, [fundsQuery.data, specialIncomeQuery.data]);

  const referralTotals = useMemo(() => {
    const stats = referralStatsQuery.data ?? [];
    return {
      direct: stats.reduce((sum, item) => sum + (item.directCount || 0), 0),
      indirect: stats.reduce((sum, item) => sum + (item.indirectCount || 0), 0),
      total: stats.reduce((sum, item) => sum + (item.count || 0), 0),
    };
  }, [referralStatsQuery.data]);

  const combinedDownlineData = useMemo<DailyStatPoint[]>(() => {
    const regular = downlineStatsQuery.data?.data ?? [];
    const superData = superDownlineStatsQuery.data?.data ?? [];

    if (regular.length === 0 && superData.length === 0) {
      return [];
    }
    if (regular.length === 0) {
      return superData.map((item) => ({
        date: item.date,
        directCount: item.directCount || 0,
        indirectCount: item.indirectCount || 0,
        count: item.count || 0,
      }));
    }
    if (superData.length === 0) {
      return regular.map((item) => ({
        date: item.date,
        directCount: item.directCount || 0,
        indirectCount: item.indirectCount || 0,
        count: item.count || 0,
      }));
    }

    const regularDates = new Set(
      regular.map((item) => item.date).filter((d) => d.length > 0),
    );
    const hasDateOverlap = superData.some(
      (item) => item.date.length > 0 && regularDates.has(item.date),
    );

    if (!hasDateOverlap) {
      const maxLen = Math.max(regular.length, superData.length);
      return Array.from({ length: maxLen }, (_, index) => {
        const reg = regular[index];
        const sup = superData[index];
        const directCount = (reg?.directCount || 0) + (sup?.directCount || 0);
        const indirectCount =
          (reg?.indirectCount || 0) + (sup?.indirectCount || 0);
        return {
          date: reg?.date || sup?.date || '',
          directCount,
          indirectCount,
          count:
            (reg?.count || 0) + (sup?.count || 0) ||
            directCount + indirectCount,
        };
      });
    }

    const superByDate = new Map<string, DailyStatPoint>();
    for (const item of superData) {
      if (!item.date) {
        continue;
      }
      const existing = superByDate.get(item.date);
      if (existing) {
        existing.directCount += item.directCount || 0;
        existing.indirectCount += item.indirectCount || 0;
        existing.count += item.count || 0;
      } else {
        superByDate.set(item.date, {
          date: item.date,
          directCount: item.directCount || 0,
          indirectCount: item.indirectCount || 0,
          count: item.count || 0,
        });
      }
    }

    const merged: DailyStatPoint[] = [];
    const consumedDates = new Set<string>();

    for (const reg of regular) {
      const sup = reg.date ? superByDate.get(reg.date) : undefined;
      if (sup) {
        consumedDates.add(reg.date);
      }
      const directCount = (reg.directCount || 0) + (sup?.directCount || 0);
      const indirectCount =
        (reg.indirectCount || 0) + (sup?.indirectCount || 0);
      merged.push({
        date: reg.date,
        directCount,
        indirectCount,
        count:
          (reg.count || 0) + (sup?.count || 0) || directCount + indirectCount,
      });
    }

    for (const sup of superData) {
      if (sup.date && consumedDates.has(sup.date)) {
        continue;
      }
      const entry = sup.date ? (superByDate.get(sup.date) ?? sup) : sup;
      if (sup.date) {
        consumedDates.add(sup.date);
      }
      const directCount = entry.directCount || 0;
      const indirectCount = entry.indirectCount || 0;
      merged.push({
        date: entry.date,
        directCount,
        indirectCount,
        count: entry.count || directCount + indirectCount,
      });
    }

    merged.sort((a, b) => {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return a.date.localeCompare(b.date);
    });

    return merged;
  }, [downlineStatsQuery.data?.data, superDownlineStatsQuery.data?.data]);

  const combinedDownlineCounts = useMemo(() => {
    const regular = downlineStatsQuery.data;
    const superData = superDownlineStatsQuery.data;
    const direct =
      regular?.uniqueSuccessfulDownline ||
      (regular?.directBuyers ?? 0) + (superData?.directBuyers ?? 0);
    const indirect =
      regular?.uniqueIndirectSuccessfulDownline ||
      (regular?.indirectBuyers ?? 0) + (superData?.indirectBuyers ?? 0);
    return {
      direct,
      indirect,
      total: direct + indirect,
    };
  }, [downlineStatsQuery.data, superDownlineStatsQuery.data]);

  const earningsBreakdown = useMemo(() => {
    const now = new Date();
    let days: number;
    const startDate = new Date(now);

    switch (earningsPeriod) {
      case '1day':
        days = 1;
        break;
      case '7days':
        days = 7;
        startDate.setDate(now.getDate() - 6);
        break;
      case '15days':
        days = 15;
        startDate.setDate(now.getDate() - 14);
        break;
      case 'month':
        days = 30;
        startDate.setDate(now.getDate() - 29);
        break;
      case 'alltime':
        days = 365;
        startDate.setDate(now.getDate() - 364);
        break;
      default:
        days = 30;
        startDate.setDate(now.getDate() - 29);
    }
    startDate.setHours(0, 0, 0, 0);

    const transactions = commissionTransactionsQuery.data ?? [];
    const periodBuckets = new Map<string, { active: number; passive: number }>();

    for (const tx of transactions) {
      if (!tx.createdAt) {
        continue;
      }
      const txDate = new Date(tx.createdAt);
      if (Number.isNaN(txDate.getTime()) || txDate < startDate || txDate > now) {
        continue;
      }
      if (tx.status !== 'completed') {
        continue;
      }

      const amount = Number(tx.amount) || 0;
      const isActive =
        (tx.type === 'commission' && tx.level === 1) ||
        (tx.type === 'fund_credit' && tx.incomeType === 'active');
      const isPassive =
        (tx.type === 'commission' &&
          typeof tx.level === 'number' &&
          tx.level >= 2 &&
          tx.level <= 120) ||
        (tx.type === 'fund_credit' && tx.incomeType === 'passive');

      if (!isActive && !isPassive) {
        continue;
      }

      const key = toLocalDateKey(txDate);
      const bucket = periodBuckets.get(key) ?? { active: 0, passive: 0 };
      if (isActive) {
        bucket.active += amount;
      }
      if (isPassive) {
        bucket.passive += amount;
      }
      periodBuckets.set(key, bucket);
    }

    const series: EarningChartSeriesPoint[] = Array.from(
      { length: days },
      (_, i) => {
        const d = new Date(startDate);
        d.setDate(startDate.getDate() + i);
        d.setHours(0, 0, 0, 0);
        const key = toLocalDateKey(d);
        const bucket = periodBuckets.get(key);
        return {
          date: key,
          label: d.toLocaleDateString('en-IN', {
            month: 'short',
            day: 'numeric',
          }),
          active: bucket?.active ?? 0,
          passive: bucket?.passive ?? 0,
        };
      },
    );

    const totalActive = series.reduce((sum, item) => sum + item.active, 0);
    const totalPassive = series.reduce((sum, item) => sum + item.passive, 0);

    return {
      series,
      totalActive,
      totalPassive,
      totalEarnings: totalActive + totalPassive,
    };
  }, [commissionTransactionsQuery.data, earningsPeriod]);

  const latestPayout = payoutHistoryQuery.data?.payouts?.[0] ?? null;

  // ---------------------------------------------------------------------------
  // GUEST MODE
  // ---------------------------------------------------------------------------
  if (!signedIn || !user) {
    return (
      <Screen
        scroll
        edges={[]}
        offline={isOffline}
        refreshing={refreshing}
        onRefresh={() => void handleRefresh()}
        contentContainerStyle={styles.container}
      >
        <GradientHeroCard variant="brand" rounded="xl" style={styles.heroWrap}>
          <View style={styles.guestEyebrowPill}>
            <Sparkles size={13} color={colors.white} strokeWidth={2.2} />
            <Text style={styles.guestEyebrowText}>Everyday Essentials</Text>
          </View>

          <Text style={styles.heroTitle}>
            Shop Everyday Essentials & Recharge Simply
          </Text>
          <Text style={styles.heroSubtitle}>
            Browse our curated catalog, handle mobile and DTH recharges, and
            keep track of your member account in one place.
          </Text>

          <View style={styles.heroCtaStack}>
            <Pressable
              onPress={() => navigateTo('/(tabs)/shop')}
              accessibilityRole="button"
              accessibilityLabel="Browse Shop"
              style={({ pressed }) => [
                styles.heroPrimaryBtn,
                pressed && styles.heroPrimaryBtnPressed,
              ]}
            >
              <ShoppingBag
                size={18}
                color={colors.brand.solid}
                strokeWidth={2.2}
              />
              <Text style={styles.heroPrimaryBtnText}>Browse Shop</Text>
              <ArrowRight
                size={16}
                color={colors.brand.solid}
                strokeWidth={2.2}
              />
            </Pressable>

            <View style={styles.heroSecondaryRow}>
              <Pressable
                onPress={() => navigateTo('/(auth)/login')}
                accessibilityRole="button"
                accessibilityLabel="Sign In"
                style={({ pressed }) => [
                  styles.heroSecondaryBtn,
                  pressed && styles.heroSecondaryBtnPressed,
                ]}
              >
                <Text style={styles.heroSecondaryBtnText}>Sign In</Text>
              </Pressable>

              <Pressable
                onPress={() => navigateTo('/(auth)/signup')}
                accessibilityRole="button"
                accessibilityLabel="Create Account"
                style={({ pressed }) => [
                  styles.heroOutlineBtn,
                  pressed && styles.heroSecondaryBtnPressed,
                ]}
              >
                <Text style={styles.heroSecondaryBtnText}>Create Account</Text>
              </Pressable>
            </View>
          </View>
        </GradientHeroCard>

        {/* Quick Feature Strip */}
        <View style={styles.featureStrip}>
          {[
            {
              key: 'shop',
              label: 'Shop',
              icon: <ShoppingBag size={20} color={colors.brand.solid} strokeWidth={2} />,
              route: '/(tabs)/shop',
            },
            {
              key: 'recharge',
              label: 'Mobile & DTH',
              icon: <Smartphone size={20} color={colors.info.solid} strokeWidth={2} />,
              route: '/(tabs)/recharge',
            },
            {
              key: 'rewards',
              label: 'Rewards',
              icon: <Gift size={20} color={colors.success.solid} strokeWidth={2} />,
              route: '/(auth)/login',
            },
            {
              key: 'support',
              label: 'Verified Support',
              icon: <Headphones size={20} color={colors.slate[700]} strokeWidth={2} />,
              route: '/(tabs)/account',
            },
          ].map((item) => (
            <Pressable
              key={item.key}
              onPress={() => navigateTo(item.route)}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              style={({ pressed }) => [
                styles.featureTile,
                pressed && styles.cardPressed,
              ]}
            >
              <View style={styles.featureTileIcon}>{item.icon}</View>
              <Text numberOfLines={2} style={styles.featureTileLabel}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <FeaturedProductsSection
          products={productsQuery.data ?? []}
          isLoading={productsQuery.isLoading}
          isError={productsQuery.isError}
          onRetry={() => void productsQuery.refetch()}
        />

        <DailyQuoteSection quotes={quotesQuery.data ?? []} />

        <GallerySection images={galleryQuery.data ?? []} />

        <TopPerformersSection
          performers={topPerformersQuery.data ?? []}
          isLoading={topPerformersQuery.isLoading}
        />
      </Screen>
    );
  }

  // ---------------------------------------------------------------------------
  // SIGNED-IN DASHBOARD MODE
  // ---------------------------------------------------------------------------
  const fullName = `${user.firstName} ${user.lastName}`.trim() || user.userId;
  const mlmLabel = mlmLevelQuery.data?.mlmLevel || user.mlmLevel || 'Free';
  const incomeLoading =
    packageSummaryQuery.isLoading ||
    superSummaryQuery.isLoading ||
    fundsQuery.isLoading;
  const incomeAllFailed =
    packageSummaryQuery.isError &&
    superSummaryQuery.isError &&
    fundsQuery.isError;

  const quickShortcuts = [
    {
      key: 'shop',
      label: 'Shop',
      icon: <ShoppingBag size={22} color={colors.brand.solid} strokeWidth={2} />,
      bg: colors.brand.softBg,
      route: '/(tabs)/shop',
    },
    {
      key: 'recharge',
      label: 'Recharge',
      icon: <Smartphone size={22} color={colors.info.solid} strokeWidth={2} />,
      bg: colors.info.bg,
      route: '/(tabs)/recharge',
    },
    {
      key: 'wallet',
      label: 'Wallet',
      icon: <Wallet size={22} color={colors.success.solid} strokeWidth={2} />,
      bg: colors.success.bg,
      route: '/(tabs)/wallet',
    },
    {
      key: 'refer',
      label: 'Refer & QR',
      icon: <Share2 size={22} color={colors.brand.solid} strokeWidth={2} />,
      bg: colors.brand.softBg,
      route: '/earn/referrals',
    },
    {
      key: 'tasks',
      label: 'Tasks',
      icon: <ListChecks size={22} color={colors.pending.text} strokeWidth={2} />,
      bg: colors.pending.bg,
      route: '/earn/tasks',
    },
    {
      key: 'team',
      label: 'My Team',
      icon: <Users size={22} color={colors.info.solid} strokeWidth={2} />,
      bg: colors.info.bg,
      route: '/earn/team',
    },
    {
      key: 'leaderboard',
      label: 'Leaderboard',
      icon: <Trophy size={22} color={colors.brand.softText} strokeWidth={2} />,
      bg: colors.brand.softBg,
      route: '/earn/leaderboard',
    },
  ];

  return (
    <Screen
      scroll
      edges={[]}
      offline={isOffline}
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
      contentContainerStyle={styles.container}
    >
      {/* Member Hero Card */}
      <GradientHeroCard variant="brand" rounded="xl" style={styles.heroWrap}>
        <View style={styles.memberTopRow}>
          {user.imageUrl ? (
            <Image
              source={{ uri: user.imageUrl }}
              style={styles.heroAvatar}
              contentFit="cover"
            />
          ) : (
            <View style={styles.heroAvatarFallback}>
              <Text style={styles.heroAvatarInitials}>
                {getInitials(fullName)}
              </Text>
            </View>
          )}

          <View style={styles.memberInfoCol}>
            <Text style={styles.heroGreeting}>Welcome back</Text>
            <Text numberOfLines={1} style={styles.heroMemberName}>
              {fullName}
            </Text>
            <Text numberOfLines={1} style={styles.heroMemberId}>
              ID: {user.userId}
            </Text>
          </View>
        </View>

        <View style={styles.heroBadgeRow}>
          <View style={styles.heroPill}>
            <ShieldCheck size={13} color={colors.white} strokeWidth={2.2} />
            <Text style={styles.heroPillText}>
              {formatMemberStatus(user.status)}
            </Text>
          </View>
          <View style={styles.heroPill}>
            <Award size={13} color={colors.white} strokeWidth={2.2} />
            <Text style={styles.heroPillText}>{mlmLabel}</Text>
          </View>
        </View>

        <View style={styles.heroDivider} />

        {/* Dual Wallets */}
        <View style={styles.walletGrid}>
          <Pressable
            onPress={() => navigateTo('/wallet/topup')}
            accessibilityRole="button"
            accessibilityLabel="Smart Wallet balance"
            style={({ pressed }) => [
              styles.walletPanel,
              pressed && styles.walletPanelPressed,
            ]}
          >
            <View style={styles.walletPanelHeader}>
              <Text style={styles.walletPanelLabel}>Smart Wallet</Text>
              <ChevronRight size={15} color="rgba(255,255,255,0.85)" />
            </View>
            {payoutBalanceQuery.isLoading ? (
              <SkeletonBlock
                width="70%"
                height={22}
                borderRadius={radius.xs}
                style={{ backgroundColor: 'rgba(255,255,255,0.28)', marginTop: 4 }}
              />
            ) : payoutBalanceQuery.isError ? (
              <Text style={styles.walletPanelAmount}>—</Text>
            ) : (
              <Text numberOfLines={1} style={styles.walletPanelAmount}>
                {formatMoney(payoutBalanceQuery.data?.smartWalletBalance ?? 0)}
              </Text>
            )}
            <Text style={styles.walletPanelHint}>Tap to add funds</Text>
          </Pressable>

          <Pressable
            onPress={() => navigateTo('/wallet/payout')}
            accessibilityRole="button"
            accessibilityLabel="Main Wallet balance"
            style={({ pressed }) => [
              styles.walletPanel,
              pressed && styles.walletPanelPressed,
            ]}
          >
            <View style={styles.walletPanelHeader}>
              <Text style={styles.walletPanelLabel}>Main Wallet</Text>
              <ChevronRight size={15} color="rgba(255,255,255,0.85)" />
            </View>
            {payoutBalanceQuery.isLoading ? (
              <SkeletonBlock
                width="70%"
                height={22}
                borderRadius={radius.xs}
                style={{ backgroundColor: 'rgba(255,255,255,0.28)', marginTop: 4 }}
              />
            ) : payoutBalanceQuery.isError ? (
              <Text style={styles.walletPanelAmount}>—</Text>
            ) : (
              <Text numberOfLines={1} style={styles.walletPanelAmount}>
                {formatMoney(payoutBalanceQuery.data?.balance ?? 0)}
              </Text>
            )}
            <Text style={styles.walletPanelHint}>View payouts</Text>
          </Pressable>
        </View>

        {payoutBalanceQuery.isError ? (
          <Pressable
            onPress={() => void payoutBalanceQuery.refetch()}
            accessibilityRole="button"
            accessibilityLabel="Retry wallet balance"
            style={styles.heroRetryRow}
          >
            <RefreshCw size={13} color={colors.white} strokeWidth={2} />
            <Text style={styles.heroRetryText}>
              Couldn&apos;t load balances. Tap to retry.
            </Text>
          </Pressable>
        ) : null}
      </GradientHeroCard>

      {/* Quick Shortcuts Strip */}
      <View style={styles.sectionBlock}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.shortcutsContent}
        >
          {quickShortcuts.map((shortcut) => (
            <Pressable
              key={shortcut.key}
              onPress={() => navigateTo(shortcut.route)}
              accessibilityRole="button"
              accessibilityLabel={shortcut.label}
              style={({ pressed }) => [
                styles.shortcutItem,
                pressed && styles.pressedSoft,
              ]}
            >
              <View
                style={[styles.shortcutIconCircle, { backgroundColor: shortcut.bg }]}
              >
                {shortcut.icon}
              </View>
              <Text numberOfLines={1} style={styles.shortcutLabel}>
                {shortcut.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* Income Summary 2x2 Grid */}
      <View style={styles.sectionBlock}>
        <SectionHeader
          eyebrow="Wallet Activity"
          title="Earnings Summary"
          actionLabel="History"
          onAction={() => navigateTo('/wallet/transactions')}
        />

        {incomeLoading ? (
          <View style={styles.summaryGrid}>
            {[0, 1, 2, 3].map((idx) => (
              <View key={idx} style={styles.summaryTileSkeleton}>
                <SkeletonBlock width="60%" height={12} />
                <SkeletonBlock
                  width="75%"
                  height={22}
                  style={{ marginTop: spacing.sm }}
                />
              </View>
            ))}
          </View>
        ) : incomeAllFailed ? (
          <InlineRetryNotice
            message="Unable to load summary figures right now."
            onRetry={() => {
              void packageSummaryQuery.refetch();
              void superSummaryQuery.refetch();
              void fundsQuery.refetch();
              void specialIncomeQuery.refetch();
            }}
          />
        ) : (
          <View style={styles.summaryGrid}>
            {[
              {
                key: 'active',
                label: 'Active Income',
                value: packageSummaryQuery.isError
                  ? '—'
                  : formatMoney(packageSummaryQuery.data?.activeIncome ?? 0),
                icon: <TrendingUp size={16} color={colors.success.solid} strokeWidth={2.2} />,
                iconBg: colors.success.bg,
              },
              {
                key: 'passive',
                label: 'Passive Income',
                value: packageSummaryQuery.isError
                  ? '—'
                  : formatMoney(packageSummaryQuery.data?.passiveIncome ?? 0),
                icon: <Layers size={16} color={colors.info.solid} strokeWidth={2.2} />,
                iconBg: colors.info.bg,
              },
              {
                key: 'super',
                label: 'Super Total',
                value: superSummaryQuery.isError
                  ? '—'
                  : formatMoney(superSummaryQuery.data?.totalEarned ?? 0),
                icon: <Sparkles size={16} color={colors.brand.solid} strokeWidth={2.2} />,
                iconBg: colors.brand.softBg,
              },
              {
                key: 'funds',
                label: 'Funds & Special',
                value:
                  fundsQuery.isError && specialIncomeQuery.isError
                    ? '—'
                    : formatMoney(fundsAndSpecialTotal),
                icon: <Award size={16} color={colors.pending.text} strokeWidth={2.2} />,
                iconBg: colors.pending.bg,
              },
            ].map((tile) => (
              <Pressable
                key={tile.key}
                onPress={() => navigateTo('/wallet/transactions')}
                accessibilityRole="button"
                accessibilityLabel={`${tile.label}: ${tile.value}`}
                style={({ pressed }) => [
                  styles.summaryTile,
                  pressed && styles.cardPressed,
                ]}
              >
                <View style={styles.summaryTileHeader}>
                  <View
                    style={[
                      styles.summaryTileIcon,
                      { backgroundColor: tile.iconBg },
                    ]}
                  >
                    {tile.icon}
                  </View>
                  <ChevronRight size={14} color={colors.slate[400]} />
                </View>
                <Text numberOfLines={1} style={styles.summaryTileLabel}>
                  {tile.label}
                </Text>
                <Text numberOfLines={1} style={styles.summaryTileValue}>
                  {tile.value}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        <Text style={styles.summaryFootnote}>
          Figures reflect recorded account activity and balances.
        </Text>
      </View>

      {/* Latest Payout Snapshot (only if real payout exists) */}
      {latestPayout ? (
        <Pressable
          onPress={() => navigateTo('/wallet/payout')}
          accessibilityRole="button"
          accessibilityLabel="View latest payout"
          style={({ pressed }) => [
            styles.latestPayoutCard,
            pressed && styles.cardPressed,
          ]}
        >
          <View style={styles.latestPayoutLeft}>
            <Text style={styles.latestPayoutLabel}>Latest Payout Request</Text>
            <Text style={styles.latestPayoutAmount}>
              {formatMoney(latestPayout.amount ?? 0)}
            </Text>
          </View>
          <View style={styles.latestPayoutRight}>
            <Badge
              label={
                latestPayout.status
                  ? latestPayout.status.charAt(0).toUpperCase() +
                    latestPayout.status.slice(1)
                  : 'Recorded'
              }
              tone={statusTone(latestPayout.status)}
            />
            <ChevronRight size={16} color={colors.slate[400]} />
          </View>
        </Pressable>
      ) : null}

      {/* Card 1: My 7 Days Referrals */}
      <View style={styles.sectionBlock}>
        <Card style={styles.chartCard}>
          <View style={styles.chartCardHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.chartCardTitle}>My 7 Days Referrals</Text>
              <Text style={styles.chartCardSubtitle}>
                Direct & indirect referral activity
              </Text>
            </View>
          </View>

          {referralStatsQuery.isLoading ? (
            <View style={styles.chartLoadingStack}>
              <View style={styles.statSummaryRow}>
                <SkeletonBlock height={62} style={{ flex: 1 }} />
                <SkeletonBlock height={62} style={{ flex: 1 }} />
                <SkeletonBlock height={62} style={{ flex: 1 }} />
              </View>
              <SkeletonBlock height={132} borderRadius={radius.md} />
            </View>
          ) : referralStatsQuery.isError ? (
            <InlineRetryNotice
              message="Unable to load referral statistics."
              onRetry={() => void referralStatsQuery.refetch()}
            />
          ) : (
            <>
              <View style={styles.statSummaryRow}>
                <View style={styles.statSummaryBox}>
                  <Text
                    numberOfLines={1}
                    style={[styles.statSummaryValue, { color: '#2563EB' }]}
                  >
                    {referralTotals.direct}
                  </Text>
                  <Text numberOfLines={2} style={styles.statSummaryLabel}>
                    Direct Referrals
                  </Text>
                </View>
                <View style={styles.statSummaryBox}>
                  <Text
                    numberOfLines={1}
                    style={[styles.statSummaryValue, { color: '#059669' }]}
                  >
                    {referralTotals.indirect}
                  </Text>
                  <Text numberOfLines={2} style={styles.statSummaryLabel}>
                    Indirect Referrals
                  </Text>
                </View>
                <View style={styles.statSummaryBox}>
                  <Text
                    numberOfLines={1}
                    style={[styles.statSummaryValue, { color: '#CC3E00' }]}
                  >
                    {referralTotals.total}
                  </Text>
                  <Text numberOfLines={2} style={styles.statSummaryLabel}>
                    Total Referrals
                  </Text>
                </View>
              </View>

              <GroupedBarChart
                data={referralStatsQuery.data ?? []}
                primaryLabel="Direct Referrals"
                secondaryLabel="Indirect Referrals"
                primaryColor="#3B82F6"
                secondaryColor="#10B981"
                emptyLabel="No referral activity recorded in the last 7 days."
              />
            </>
          )}
        </Card>
      </View>

      {/* Card 2: Package Buyers by Referral Level (Package + Super Package) */}
      <View style={styles.sectionBlock}>
        <Card style={styles.chartCard}>
          <View style={styles.chartCardHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.chartCardTitle}>
                Package Buyers by Referral Level (Package + Super Package)
              </Text>
              <Text style={styles.chartCardSubtitle}>
                Combined regular & super package downline buyers
              </Text>
            </View>
          </View>

          <PeriodChipRow
            label="Regular Packages Period"
            value={downlinePeriod}
            onChange={setDownlinePeriod}
            activeColor="#059669"
          />

          <PeriodChipRow
            label="Super Packages Period"
            value={superDownlinePeriod}
            onChange={setSuperDownlinePeriod}
            activeColor="#059669"
          />

          {downlineStatsQuery.isLoading || superDownlineStatsQuery.isLoading ? (
            <View style={styles.chartLoadingStack}>
              <View style={styles.statSummaryRow}>
                <SkeletonBlock height={62} style={{ flex: 1 }} />
                <SkeletonBlock height={62} style={{ flex: 1 }} />
                <SkeletonBlock height={62} style={{ flex: 1 }} />
              </View>
              <SkeletonBlock height={132} borderRadius={radius.md} />
            </View>
          ) : downlineStatsQuery.isError && superDownlineStatsQuery.isError ? (
            <InlineRetryNotice
              message="Unable to load package buyer statistics."
              onRetry={() => {
                void downlineStatsQuery.refetch();
                void superDownlineStatsQuery.refetch();
              }}
            />
          ) : (
            <>
              {downlineStatsQuery.isError ? (
                <InlineRetryNotice
                  message="Regular package buyer stats couldn't load. Showing super package data."
                  onRetry={() => void downlineStatsQuery.refetch()}
                />
              ) : null}

              {superDownlineStatsQuery.isError ? (
                <InlineRetryNotice
                  message="Super package buyer stats couldn't load. Showing regular package data."
                  onRetry={() => void superDownlineStatsQuery.refetch()}
                />
              ) : null}

              <View style={styles.statSummaryRow}>
                <View style={styles.statSummaryBox}>
                  <Text
                    numberOfLines={1}
                    style={[styles.statSummaryValue, { color: '#D97706' }]}
                  >
                    {combinedDownlineCounts.direct}
                  </Text>
                  <Text numberOfLines={2} style={styles.statSummaryLabel}>
                    Direct Buyers
                  </Text>
                </View>
                <View style={styles.statSummaryBox}>
                  <Text
                    numberOfLines={1}
                    style={[styles.statSummaryValue, { color: '#DB2777' }]}
                  >
                    {combinedDownlineCounts.indirect}
                  </Text>
                  <Text numberOfLines={2} style={styles.statSummaryLabel}>
                    Indirect Buyers
                  </Text>
                </View>
                <View style={styles.statSummaryBox}>
                  <Text
                    numberOfLines={1}
                    style={[styles.statSummaryValue, { color: '#059669' }]}
                  >
                    {combinedDownlineCounts.total}
                  </Text>
                  <Text numberOfLines={2} style={styles.statSummaryLabel}>
                    Total Buyers
                  </Text>
                </View>
              </View>

              <GroupedBarChart
                data={combinedDownlineData}
                primaryLabel="Direct Package Buyers"
                secondaryLabel="Indirect Package Buyers"
                primaryColor="#F59E0B"
                secondaryColor="#EC4899"
                emptyLabel="No package buyer activity recorded for this period."
              />
            </>
          )}
        </Card>
      </View>

      {/* Card 3: Earning Breakdown */}
      <View style={styles.sectionBlock}>
        <Card style={styles.chartCard}>
          <View style={styles.chartCardHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.chartCardTitle}>
                {getEarningsPeriodTitle(earningsPeriod)}
              </Text>
              <Text style={styles.chartCardSubtitle}>
                Active (Level 1) & passive (Level 2+) commission earnings
              </Text>
            </View>
          </View>

          <PeriodChipRow
            value={earningsPeriod}
            onChange={setEarningsPeriod}
            activeColor="#2563EB"
          />

          {commissionTransactionsQuery.isLoading ? (
            <View style={styles.chartLoadingStack}>
              <View style={styles.earningCardsCol}>
                <SkeletonBlock height={76} borderRadius={radius.md} />
                <SkeletonBlock height={76} borderRadius={radius.md} />
                <SkeletonBlock height={76} borderRadius={radius.md} />
              </View>
              <SkeletonBlock height={172} borderRadius={radius.md} />
            </View>
          ) : commissionTransactionsQuery.isError ? (
            <InlineRetryNotice
              message="Unable to load earning breakdown."
              onRetry={() => void commissionTransactionsQuery.refetch()}
            />
          ) : (
            <>
              <View style={styles.earningCardsCol}>
                <View style={[styles.earningCard, styles.earningCardBlue]}>
                  <Text style={[styles.earningCardLabel, { color: '#2563EB' }]}>
                    Active Income
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.earningCardValue, { color: '#1D4ED8' }]}
                  >
                    {formatMoney(earningsBreakdown.totalActive)}
                  </Text>
                  <Text style={[styles.earningCardSub, { color: '#3B82F6' }]}>
                    Level 1 Commissions
                  </Text>
                </View>

                <View style={[styles.earningCard, styles.earningCardGreen]}>
                  <Text style={[styles.earningCardLabel, { color: '#059669' }]}>
                    Passive Income
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.earningCardValue, { color: '#047857' }]}
                  >
                    {formatMoney(earningsBreakdown.totalPassive)}
                  </Text>
                  <Text style={[styles.earningCardSub, { color: '#10B981' }]}>
                    Level 2+ Commissions
                  </Text>
                </View>

                <View style={[styles.earningCard, styles.earningCardPurple]}>
                  <Text style={[styles.earningCardLabel, { color: '#7C3AED' }]}>
                    Total Earnings
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.earningCardValue, { color: '#6D28D9' }]}
                  >
                    {formatMoney(earningsBreakdown.totalEarnings)}
                  </Text>
                  <Text style={[styles.earningCardSub, { color: '#8B5CF6' }]}>
                    {`${getEarningsPeriodShortLabel(earningsPeriod)} Total`}
                  </Text>
                </View>
              </View>

              <EarningLineChart
                series={earningsBreakdown.series}
                emptyLabel="No commission earnings recorded for this period."
              />
            </>
          )}
        </Card>
      </View>

      {/* Featured Products */}
      <FeaturedProductsSection
        products={productsQuery.data ?? []}
        isLoading={productsQuery.isLoading}
        isError={productsQuery.isError}
        onRetry={() => void productsQuery.refetch()}
      />

      <DailyQuoteSection quotes={quotesQuery.data ?? []} />

      <GallerySection images={galleryQuery.data ?? []} />

      <TopPerformersSection
        performers={topPerformersQuery.data ?? []}
        isLoading={topPerformersQuery.isLoading}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  heroWrap: {
    width: '100%',
  },
  guestEyebrowPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginBottom: spacing.md,
  },
  guestEyebrowText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.white,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontFamily: fonts.bold,
    fontSize: 23,
    lineHeight: 30,
    color: colors.white,
    letterSpacing: -0.3,
    marginBottom: spacing.sm,
  },
  heroSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255, 255, 255, 0.9)',
    marginBottom: spacing.xl,
  },
  heroCtaStack: {
    gap: spacing.sm + 2,
  },
  heroPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: touchTarget,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.lg,
  },
  heroPrimaryBtnPressed: {
    backgroundColor: colors.slate[100],
  },
  heroPrimaryBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.brand.solid,
  },
  heroSecondaryRow: {
    flexDirection: 'row',
    gap: spacing.sm + 2,
  },
  heroSecondaryBtn: {
    flex: 1,
    minHeight: touchTarget,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  heroOutlineBtn: {
    flex: 1,
    minHeight: touchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.42)',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  heroSecondaryBtnPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  heroSecondaryBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.white,
  },
  featureStrip: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  featureTile: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    gap: spacing.sm,
    ...shadows.subtle,
  },
  featureTileIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.slate[50],
    borderWidth: 1,
    borderColor: colors.slate[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTileLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text.primary,
    textAlign: 'center',
  },
  memberTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  heroAvatar: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.4)',
  },
  heroAvatarFallback: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAvatarInitials: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.white,
  },
  memberInfoCol: {
    flex: 1,
    gap: 1,
  },
  heroGreeting: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(255, 255, 255, 0.82)',
  },
  heroMemberName: {
    fontFamily: fonts.bold,
    fontSize: 19,
    lineHeight: 24,
    color: colors.white,
  },
  heroMemberId: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  heroBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
  },
  heroPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 15,
    color: colors.white,
  },
  heroDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    marginVertical: spacing.lg,
  },
  walletGrid: {
    flexDirection: 'row',
    gap: spacing.sm + 2,
  },
  walletPanel: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 2,
  },
  walletPanelPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  walletPanelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  walletPanelLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(255, 255, 255, 0.88)',
  },
  walletPanelAmount: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.white,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  walletPanelHint: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: 'rgba(255, 255, 255, 0.78)',
    marginTop: 2,
  },
  heroRetryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    marginTop: spacing.md,
    alignSelf: 'flex-start',
    paddingVertical: spacing.xs,
  },
  heroRetryText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.white,
    textDecorationLine: 'underline',
  },
  sectionBlock: {
    gap: spacing.md,
  },
  shortcutsContent: {
    gap: spacing.md,
    paddingVertical: spacing.xxs,
  },
  shortcutItem: {
    width: 68,
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  shortcutIconCircle: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.subtle,
  },
  shortcutLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm + 2,
  },
  summaryTile: {
    width: '48.2%',
    flexGrow: 1,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md + 2,
    gap: spacing.xs,
    ...shadows.subtle,
  },
  summaryTileSkeleton: {
    width: '48.2%',
    flexGrow: 1,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md + 2,
  },
  summaryTileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  summaryTileIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTileLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text.muted,
  },
  summaryTileValue: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  summaryFootnote: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: -spacing.xs,
  },
  latestPayoutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    ...shadows.subtle,
  },
  latestPayoutLeft: {
    gap: 2,
  },
  latestPayoutLabel: {
    ...typography.caption,
    color: colors.text.muted,
  },
  latestPayoutAmount: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  latestPayoutRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  chartCard: {
    gap: spacing.md,
  },
  chartCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  chartCardTitle: {
    ...typography.subheading,
    color: colors.text.primary,
  },
  chartCardSubtitle: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: 1,
  },
  chartLoadingStack: {
    gap: spacing.md,
  },
  statSummaryRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  statSummaryBox: {
    flex: 1,
    backgroundColor: colors.slate[50],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.slate[200],
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  statSummaryValue: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 25,
    fontVariant: ['tabular-nums'],
  },
  statSummaryLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  earningCardsCol: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  earningCard: {
    flex: 1,
    minWidth: 100,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  earningCardBlue: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  earningCardGreen: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  earningCardPurple: {
    backgroundColor: '#FAF5FF',
    borderColor: '#E9D5FF',
  },
  earningCardLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 15,
    textAlign: 'center',
  },
  earningCardValue: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
  },
  earningCardSub: {
    fontFamily: fonts.medium,
    fontSize: 10,
    lineHeight: 13,
    textAlign: 'center',
  },
  horizontalScrollContent: {
    gap: spacing.md,
    paddingRight: spacing.xs,
  },
  productCard: {
    width: 168,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadows.subtle,
  },
  productCardSkeleton: {
    width: 168,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
  },
  productImageWrap: {
    width: '100%',
    height: 128,
    backgroundColor: colors.slate[100],
    position: 'relative',
  },
  productImage: {
    width: '100%',
    height: '100%',
  },
  productImagePlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featuredTag: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.softBorder,
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  featuredTagText: {
    fontFamily: fonts.semiBold,
    fontSize: 10,
    lineHeight: 13,
    color: colors.brand.softText,
  },
  productMeta: {
    padding: spacing.md,
    gap: 3,
  },
  productCategory: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text.muted,
  },
  productTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text.primary,
    minHeight: 36,
  },
  productPrice: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.brand.solid,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  productPriceMuted: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text.muted,
    marginTop: 2,
  },
  quoteCard: {
    gap: spacing.md,
  },
  quoteCardHorizontal: {
    width: 300,
  },
  quoteImage: {
    width: '100%',
    height: 140,
    borderRadius: radius.md,
  },
  quoteBody: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + 2,
  },
  quoteIconWrap: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  quoteText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 21,
    color: colors.text.primary,
  },
  quoteFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  quoteAuthor: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.brand.softText,
    flex: 1,
  },
  quoteCategoryBadge: {
    paddingVertical: 2,
    paddingHorizontal: spacing.sm,
  },
  galleryCard: {
    width: 220,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadows.subtle,
  },
  galleryImage: {
    width: '100%',
    height: 140,
    backgroundColor: colors.slate[100],
  },
  galleryCaption: {
    padding: spacing.md,
    gap: 2,
  },
  galleryTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text.primary,
  },
  galleryCategory: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.text.muted,
  },
  performersCard: {
    overflow: 'hidden',
  },
  performerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
    minHeight: 60,
  },
  performerRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.slate[100],
  },
  rankBadge: {
    width: 26,
    height: 26,
    borderRadius: radius.full,
    backgroundColor: colors.slate[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeGold: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  rankBadgeSilver: {
    backgroundColor: colors.slate[200],
  },
  rankBadgeBronze: {
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
  },
  rankText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.slate[600],
    fontVariant: ['tabular-nums'],
  },
  rankTextTop: {
    color: colors.slate[900],
  },
  performerAvatar: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.slate[100],
  },
  performerAvatarFallback: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  performerInitials: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brand.softText,
  },
  performerInfo: {
    flex: 1,
    gap: 1,
  },
  performerName: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text.primary,
  },
  performerId: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text.muted,
  },
  performerAmount: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  complianceNote: {
    backgroundColor: colors.slate[50],
    borderTopWidth: 1,
    borderTopColor: colors.slate[100],
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  complianceNoteText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.text.muted,
    textAlign: 'center',
  },
  inlineRetryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  inlineRetryText: {
    ...typography.caption,
    color: colors.text.secondary,
    flex: 1,
  },
  inlineRetryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
    minHeight: 36,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
  },
  inlineRetryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.brand.solid,
  },
  emptySectionCard: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xl,
  },
  emptySectionText: {
    ...typography.caption,
    color: colors.text.secondary,
    textAlign: 'center',
    maxWidth: 280,
  },
  cardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  pressedSoft: {
    opacity: 0.72,
  },
});
