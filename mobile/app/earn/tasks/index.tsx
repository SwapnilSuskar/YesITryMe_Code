import React from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Stack, router, type Href } from 'expo-router';
import {
  ChevronRight,
  Clock,
  Coins,
  Eye,
  Heart,
  MessageSquare,
  Play,
  Share2,
  Video,
} from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  EmptyState,
  ErrorState,
  GradientHeroCard,
  Screen,
  SkeletonList,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import {
  VIDEO_COIN_REWARDS,
  formatDuration,
  formatMemberDate,
  getVideoTasks,
  type EngagementVideo,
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
  typography,
} from '@/theme/tokens';

const REWARD_PILLS = [
  { key: 'view', label: `+${VIDEO_COIN_REWARDS.view} View`, Icon: Eye },
  { key: 'like', label: `+${VIDEO_COIN_REWARDS.like} Like`, Icon: Heart },
  {
    key: 'comment',
    label: `+${VIDEO_COIN_REWARDS.comment} Comment`,
    Icon: MessageSquare,
  },
  { key: 'share', label: `+${VIDEO_COIN_REWARDS.share} Share`, Icon: Share2 },
] as const;

const TOTAL_PER_VIDEO =
  VIDEO_COIN_REWARDS.view +
  VIDEO_COIN_REWARDS.like +
  VIDEO_COIN_REWARDS.comment +
  VIDEO_COIN_REWARDS.share;

interface VideoCardProps {
  video: EngagementVideo;
  onPress: () => void;
}

function VideoTaskCard({ video, onPress }: VideoCardProps): React.ReactElement {
  const durationLabel = formatDuration(video.durationSeconds);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open video task ${video.title}`}
      style={({ pressed }) => [
        styles.videoCard,
        pressed && styles.videoCardPressed,
      ]}
    >
      <View style={styles.thumbBanner}>
        <View style={styles.playCircle}>
          <Play
            size={20}
            color={colors.white}
            fill={colors.white}
            strokeWidth={2}
          />
        </View>

        <View style={styles.thumbTopRight}>
          <View style={styles.totalCoinsBadge}>
            <Coins size={12} color="#92400E" strokeWidth={2.2} />
            <Text style={styles.totalCoinsText}>+{TOTAL_PER_VIDEO}</Text>
          </View>
        </View>

        {durationLabel ? (
          <View style={styles.durationPill}>
            <Clock size={11} color={colors.white} strokeWidth={2.2} />
            <Text style={styles.durationText}>{durationLabel}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.videoTitle} numberOfLines={2}>
          {video.title}
        </Text>

        {video.description?.trim() ? (
          <Text style={styles.videoDescription} numberOfLines={2}>
            {video.description.trim()}
          </Text>
        ) : null}

        <View style={styles.pillsWrap}>
          {REWARD_PILLS.map(({ key, label, Icon }) => (
            <View key={key} style={styles.rewardPill}>
              <Icon size={12} color={colors.brand.solid} strokeWidth={2.2} />
              <Text style={styles.rewardPillText}>{label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.cardFooter}>
          <Text style={styles.dateText}>
            Posted {formatMemberDate(video.createdAt)}
          </Text>
          <View style={styles.openHint}>
            <Text style={styles.openHintText}>Watch & Claim</Text>
            <ChevronRight
              size={15}
              color={colors.brand.solid}
              strokeWidth={2.4}
            />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

export default function VideoTasksScreen(): React.ReactElement {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const tasksQuery = useQuery({
    queryKey: queryKeys.tasks.list(),
    queryFn: getVideoTasks,
    enabled: isAuthenticated,
    staleTime: 60_000,
  });

  const stackOptions = {
    title: 'Video Tasks',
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

  if (!isAuthenticated) {
    return (
      <Screen
        scroll
        edges={['bottom']}
        offline={isOffline}
        contentContainerStyle={styles.gateContainer}
      >
        <Stack.Screen options={stackOptions} />
        <AuthGateCard
          title="Watch & claim coins"
          description="Sign in to browse active engagement videos and claim coins for watching, liking, commenting, and sharing."
          icon={<Video size={24} color={colors.brand.solid} strokeWidth={2} />}
        />
      </Screen>
    );
  }

  const videos = tasksQuery.data ?? [];

  const listHeader = (
    <GradientHeroCard variant="brand" rounded="xl" style={styles.heroCard}>
      <View style={styles.heroContent}>
        <View style={styles.heroEyebrow}>
          <Coins size={13} color="#FDE68A" strokeWidth={2.2} />
          <Text style={styles.heroEyebrowText}>Engagement Rewards</Text>
        </View>
        <Text style={styles.heroTitle}>Up to +{TOTAL_PER_VIDEO} coins per video</Text>
        <Text style={styles.heroSubtitle}>
          Watch at least 30 seconds to unlock view coins, then complete likes,
          comments, or eligible shares.
        </Text>

        <View style={styles.heroRewardsRow}>
          {REWARD_PILLS.map(({ key, label }) => (
            <View key={key} style={styles.heroPill}>
              <Text style={styles.heroPillText}>{label}</Text>
            </View>
          ))}
        </View>
      </View>
    </GradientHeroCard>
  );

  return (
    <Screen edges={['bottom']} offline={isOffline}>
      <Stack.Screen options={stackOptions} />

      <FlatList
        data={tasksQuery.isLoading || tasksQuery.isError ? [] : videos}
        keyExtractor={(item) => item._id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={listHeader}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={tasksQuery.isRefetching}
            onRefresh={() => {
              void tasksQuery.refetch();
            }}
            colors={[colors.brand.solid]}
            tintColor={colors.brand.solid}
          />
        }
        ListEmptyComponent={
          tasksQuery.isLoading ? (
            <SkeletonList count={3} lines={2} showHeaderBadge={false} />
          ) : tasksQuery.isError ? (
            <ErrorState
              title="Could not load video tasks"
              message={extractApiError(tasksQuery.error).message}
              onRetry={() => {
                void tasksQuery.refetch();
              }}
            />
          ) : (
            <EmptyState
              icon={<Video size={26} color={colors.slate[500]} strokeWidth={1.8} />}
              title="No active video tasks"
              description="New community videos appear here as soon as they are published."
              actionLabel="Refresh"
              onAction={() => {
                void tasksQuery.refetch();
              }}
            />
          )
        }
        renderItem={({ item }) => (
          <VideoTaskCard
            video={item}
            onPress={() => router.push(`/earn/tasks/${item._id}` as Href)}
          />
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  gateContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  listContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
    flexGrow: 1,
  },
  heroCard: {
    marginBottom: spacing.lg,
  },
  heroContent: {
    gap: spacing.xs + 2,
  },
  heroEyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    marginBottom: spacing.xxs,
  },
  heroEyebrowText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: colors.white,
  },
  heroTitle: {
    fontFamily: fonts.bold,
    fontSize: 21,
    lineHeight: 27,
    color: colors.white,
  },
  heroSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255, 255, 255, 0.86)',
  },
  heroRewardsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
    marginTop: spacing.sm,
  },
  heroPill: {
    backgroundColor: 'rgba(15, 23, 42, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  heroPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 15,
    color: colors.white,
  },
  separator: {
    height: spacing.md,
  },
  videoCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadows.card,
  },
  videoCardPressed: {
    opacity: 0.94,
    transform: [{ scale: 0.99 }],
  },
  thumbBanner: {
    height: 120,
    backgroundColor: colors.slate[900],
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  playCircle: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.brand.solid,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 2,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  thumbTopRight: {
    position: 'absolute',
    top: spacing.sm + 2,
    right: spacing.sm + 2,
  },
  totalCoinsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  totalCoinsText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    color: '#92400E',
    fontVariant: ['tabular-nums'],
  },
  durationPill: {
    position: 'absolute',
    bottom: spacing.sm,
    right: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  durationText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  cardBody: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  videoTitle: {
    ...typography.subheading,
    color: colors.text.primary,
  },
  videoDescription: {
    ...typography.caption,
    color: colors.text.secondary,
    lineHeight: 18,
  },
  pillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
    marginTop: spacing.xxs,
  },
  rewardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  rewardPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 15,
    color: colors.brand.softText,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  dateText: {
    ...typography.caption,
    color: colors.text.muted,
  },
  openHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  openHintText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.brand.solid,
  },
});
