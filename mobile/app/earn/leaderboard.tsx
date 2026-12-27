import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, router } from 'expo-router';
import { Award, Crown, Info, Medal, Trophy, Users } from 'lucide-react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  GradientHeroCard,
  Screen,
  SegmentedTabs,
  SkeletonCard,
  SkeletonList,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import {
  formatStatusLabel,
  getInitials,
  getMemberDisplayName,
  getTopDownlinePerformers,
  getTopPerformers,
  type PerformerItem,
} from '@/services/earnApi';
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
  typography,
} from '@/theme/tokens';
import { formatMoney } from '@/utils/format';

type LeaderboardTab = 'platform' | 'downline';

const RANK_STYLES = {
  1: {
    ring: '#F59E0B',
    bg: '#FFFBEB',
    badgeBg: '#FEF3C7',
    text: '#92400E',
    pedestalHeight: 108,
    avatarSize: 72,
    label: '#1',
  },
  2: {
    ring: '#94A3B8',
    bg: '#F8FAFC',
    badgeBg: '#E2E8F0',
    text: '#334155',
    pedestalHeight: 82,
    avatarSize: 60,
    label: '#2',
  },
  3: {
    ring: '#C27442',
    bg: '#FFF7ED',
    badgeBg: '#FFEDD5',
    text: '#9A3412',
    pedestalHeight: 68,
    avatarSize: 60,
    label: '#3',
  },
} as const;

interface PerformerAvatarProps {
  item: PerformerItem;
  size: number;
  ringColor: string;
  tintBg: string;
  textColor: string;
}

function PerformerAvatar({
  item,
  size,
  ringColor,
  tintBg,
  textColor,
}: PerformerAvatarProps): React.ReactElement {
  const displayName = getMemberDisplayName(item);
  const initials = getInitials(displayName);
  const innerSize = size - 6;

  return (
    <View
      style={[
        styles.avatarRing,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: ringColor,
          backgroundColor: tintBg,
        },
      ]}
    >
      {item.imageUrl ? (
        <Image
          source={{ uri: item.imageUrl }}
          style={{
            width: innerSize,
            height: innerSize,
            borderRadius: innerSize / 2,
          }}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <Text
          style={[
            styles.avatarInitials,
            {
              fontSize: size >= 70 ? 22 : 18,
              color: textColor,
            },
          ]}
        >
          {initials}
        </Text>
      )}
    </View>
  );
}

interface PodiumSlotProps {
  rank: 1 | 2 | 3;
  item: PerformerItem;
}

function PodiumSlot({ rank, item }: PodiumSlotProps): React.ReactElement {
  const style = RANK_STYLES[rank];
  const displayName = getMemberDisplayName(item);
  const value =
    typeof item.computedTotal === 'number'
      ? item.computedTotal
      : item.totalEarned ?? 0;

  return (
    <View style={[styles.podiumColumn, rank === 1 && styles.podiumColumnFirst]}>
      <View style={styles.podiumIconWrap}>
        {rank === 1 ? (
          <Crown size={22} color="#F59E0B" fill="#FDE68A" strokeWidth={2} />
        ) : rank === 2 ? (
          <Medal size={18} color="#64748B" strokeWidth={2} />
        ) : (
          <Award size={18} color="#C27442" strokeWidth={2} />
        )}
      </View>

      <PerformerAvatar
        item={item}
        size={style.avatarSize}
        ringColor={style.ring}
        tintBg={style.bg}
        textColor={style.text}
      />

      <Text style={styles.podiumName} numberOfLines={2}>
        {displayName}
      </Text>

      <Text style={styles.podiumAmount} numberOfLines={1}>
        {formatMoney(value)}
      </Text>

      <View
        style={[
          styles.pedestal,
          {
            height: style.pedestalHeight,
            backgroundColor: style.bg,
            borderColor: style.ring,
          },
        ]}
      >
        <Text
          style={[
            styles.pedestalRank,
            rank === 1 && styles.pedestalRankFirst,
            { color: style.text },
          ]}
        >
          {style.label}
        </Text>
        <Text style={[styles.pedestalId, { color: style.text }]} numberOfLines={1}>
          {item.userId}
        </Text>
      </View>
    </View>
  );
}

export default function LeaderboardScreen(): React.ReactElement {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const [activeTab, setActiveTab] = useState<LeaderboardTab>('platform');

  const effectiveTab: LeaderboardTab = isAuthenticated ? activeTab : 'platform';

  const platformQuery = useQuery({
    queryKey: queryKeys.dashboard.topPerformers,
    queryFn: getTopPerformers,
    staleTime: 60_000,
  });

  const downlineQuery = useQuery({
    queryKey: queryKeys.dashboard.topDownlinePerformers,
    queryFn: getTopDownlinePerformers,
    enabled: isAuthenticated && effectiveTab === 'downline',
    staleTime: 60_000,
  });

  const activeQuery = effectiveTab === 'downline' ? downlineQuery : platformQuery;
  const items = activeQuery.data ?? [];
  const topThree = items.slice(0, 3);

  const stackOptions = {
    title: 'Leaderboard',
    headerBackTitle: 'Back',
    headerShadowVisible: false,
    headerStyle: { backgroundColor: colors.slate[50] },
    headerTintColor: colors.text.primary,
    headerTitleStyle: {
      fontFamily: fonts.semiBold,
      fontSize: 17,
      color: colors.text.primary,
    },
  };

  return (
    <Screen
      scroll
      edges={['bottom']}
      offline={isOffline}
      refreshing={activeQuery.isRefetching}
      onRefresh={() => {
        void activeQuery.refetch();
      }}
      contentContainerStyle={styles.container}
    >
      <Stack.Screen options={stackOptions} />

      <GradientHeroCard variant="dark" rounded="xl">
        <View style={styles.heroRow}>
          <View style={styles.heroText}>
            <View style={styles.heroPill}>
              <Trophy size={13} color="#FCD34D" strokeWidth={2.2} />
              <Text style={styles.heroPillText}>Community Activity</Text>
            </View>
            <Text style={styles.heroTitle}>
              {effectiveTab === 'downline'
                ? 'My Downline Top 3'
                : 'Platform Top 3'}
            </Text>
            <Text style={styles.heroSubtitle}>
              Recorded historical totals across active member accounts.
            </Text>
          </View>
          <View style={styles.heroTrophyCircle}>
            <Trophy size={28} color="#FCD34D" strokeWidth={1.8} />
          </View>
        </View>
      </GradientHeroCard>

      {isAuthenticated ? (
        <SegmentedTabs
          value={effectiveTab}
          onChange={setActiveTab}
          options={[
            { value: 'platform', label: 'Platform Top 3' },
            { value: 'downline', label: 'My Downline Top 3' },
          ]}
        />
      ) : null}

      {activeQuery.isLoading ? (
        <View style={styles.loadingWrap}>
          <SkeletonCard showAvatar={false} lines={3} />
          <SkeletonList count={3} lines={1} showHeaderBadge />
        </View>
      ) : activeQuery.isError ? (
        <ErrorState
          title="Could not load leaderboard"
          message={extractApiError(activeQuery.error).message}
          onRetry={() => {
            void activeQuery.refetch();
          }}
        />
      ) : topThree.length === 0 ? (
        <EmptyState
          icon={<Trophy size={26} color={colors.slate[500]} strokeWidth={1.8} />}
          title={
            effectiveTab === 'downline'
              ? 'No downline rankings yet'
              : 'No leaderboard data yet'
          }
          description={
            effectiveTab === 'downline'
              ? 'Once members in your downline have recorded activity, the top 3 will appear here.'
              : 'Check back soon for updated community activity.'
          }
        />
      ) : (
        <>
          <Card style={styles.podiumCard}>
            <View style={styles.podiumStage}>
              {topThree.length === 1 ? (
                <PodiumSlot rank={1} item={topThree[0]} />
              ) : topThree.length === 2 ? (
                <>
                  <PodiumSlot rank={2} item={topThree[1]} />
                  <PodiumSlot rank={1} item={topThree[0]} />
                </>
              ) : (
                <>
                  <PodiumSlot rank={2} item={topThree[1]} />
                  <PodiumSlot rank={1} item={topThree[0]} />
                  <PodiumSlot rank={3} item={topThree[2]} />
                </>
              )}
            </View>
          </Card>

          <View style={styles.listSection}>
            {topThree.map((item, idx) => {
              const rank = (idx + 1) as 1 | 2 | 3;
              const style = RANK_STYLES[rank];
              const displayName = getMemberDisplayName(item);
              const value =
                typeof item.computedTotal === 'number'
                  ? item.computedTotal
                  : item.totalEarned ?? 0;

              return (
                <Card key={item.userId} style={styles.rankCard}>
                  <View
                    style={[
                      styles.rankBadge,
                      {
                        backgroundColor: style.badgeBg,
                        borderColor: style.ring,
                      },
                    ]}
                  >
                    <Text style={[styles.rankBadgeText, { color: style.text }]}>
                      {rank}
                    </Text>
                  </View>

                  <PerformerAvatar
                    item={item}
                    size={44}
                    ringColor={style.ring}
                    tintBg={style.bg}
                    textColor={style.text}
                  />

                  <View style={styles.rankMeta}>
                    <Text style={styles.rankName} numberOfLines={1}>
                      {displayName}
                    </Text>
                    <View style={styles.rankSubRow}>
                      <Text style={styles.rankId}>{item.userId}</Text>
                      {item.status ? (
                        <Badge
                          label={formatStatusLabel(item.status)}
                          tone={statusTone(item.status)}
                          style={styles.statusChip}
                        />
                      ) : null}
                    </View>
                  </View>

                  <Text style={styles.rankAmount}>{formatMoney(value)}</Text>
                </Card>
              );
            })}
          </View>
        </>
      )}

      {!isAuthenticated ? (
        <Card variant="inset" style={styles.guestPrompt}>
          <View style={styles.guestPromptHeader}>
            <Users size={18} color={colors.brand.solid} strokeWidth={2} />
            <Text style={styles.guestPromptTitle}>Want to see your team?</Text>
          </View>
          <Text style={styles.guestPromptBody}>
            Sign in to switch to My Downline Top 3 and view activity within your
            own referral network.
          </Text>
          <Button
            title="Sign In"
            variant="outline"
            size="sm"
            onPress={() => router.push('/(auth)/login')}
          />
        </Card>
      ) : null}

      <Card variant="inset" style={styles.disclaimerCard}>
        <Info size={16} color={colors.slate[500]} strokeWidth={2} />
        <Text style={styles.disclaimerText}>
          Historical platform activity; no earnings are guaranteed. Individual
          results vary based on participation and team activity.
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  heroText: {
    flex: 1,
    gap: spacing.xs,
  },
  heroPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    marginBottom: spacing.xxs,
  },
  heroPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 14,
    color: '#FDE68A',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
    color: colors.white,
  },
  heroSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.slate[300],
  },
  heroTrophyCircle: {
    width: 58,
    height: 58,
    borderRadius: radius.full,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(252, 211, 77, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingWrap: {
    gap: spacing.md,
  },
  podiumCard: {
    paddingTop: spacing.xl,
    paddingHorizontal: spacing.md,
    paddingBottom: 0,
    overflow: 'hidden',
  },
  podiumStage: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  podiumColumn: {
    flex: 1,
    alignItems: 'center',
    maxWidth: 120,
  },
  podiumColumnFirst: {
    maxWidth: 136,
  },
  podiumIconWrap: {
    height: 26,
    justifyContent: 'flex-end',
    marginBottom: spacing.xs,
  },
  avatarRing: {
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarInitials: {
    fontFamily: fonts.bold,
  },
  podiumName: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    lineHeight: 17,
    color: colors.text.primary,
    textAlign: 'center',
    marginTop: spacing.sm,
    minHeight: 34,
  },
  podiumAmount: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 17,
    color: colors.brand.solid,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  pedestal: {
    width: '100%',
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    borderWidth: 1,
    borderBottomWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    gap: 2,
  },
  pedestalRank: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 24,
  },
  pedestalRankFirst: {
    fontSize: 26,
    lineHeight: 30,
  },
  pedestalId: {
    fontFamily: fonts.medium,
    fontSize: 10,
    lineHeight: 13,
    opacity: 0.85,
  },
  listSection: {
    gap: spacing.md,
  },
  rankCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    ...shadows.subtle,
  },
  rankBadge: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
  },
  rankMeta: {
    flex: 1,
    gap: 3,
  },
  rankName: {
    ...typography.bodyMedium,
    fontFamily: fonts.semiBold,
  },
  rankSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  rankId: {
    ...typography.caption,
    color: colors.text.muted,
  },
  statusChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
  },
  rankAmount: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  guestPrompt: {
    gap: spacing.sm,
  },
  guestPromptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  guestPromptTitle: {
    ...typography.subheading,
  },
  guestPromptBody: {
    ...typography.caption,
    color: colors.text.secondary,
    lineHeight: 18,
  },
  disclaimerCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  disclaimerText: {
    ...typography.caption,
    color: colors.text.muted,
    flex: 1,
    lineHeight: 18,
  },
});
