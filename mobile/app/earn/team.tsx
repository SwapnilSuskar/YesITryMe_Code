import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import {
  Award,
  Check,
  ChevronRight,
  Copy,
  MessageCircle,
  Search,
  Users,
  X,
} from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorState,
  GradientHeroCard,
  Input,
  Screen,
  SegmentedTabs,
  SkeletonCard,
  SkeletonList,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import {
  buildWhatsAppLink,
  flattenReferralTree,
  formatMemberDate,
  formatStatusLabel,
  getDownlineStats,
  getInitials,
  getMemberDisplayName,
  getReferralTree,
  getTeamStructure,
  isActiveStatus,
  type FlattenedReferralNode,
  type TeamStructureData,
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
import { notifySuccess, tapLight } from '@/utils/haptics';

type TeamTab = 'direct' | 'all' | 'active';
type StatusFilter = 'all' | 'active' | 'kyc_verified' | 'free';

const PAGE_SIZE = 20;

const STATUS_FILTERS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'kyc_verified', label: 'KYC Verified' },
  { value: 'free', label: 'Free' },
];

interface NextGoal {
  title: string;
  metricLabel: string;
  current: number;
  required: number;
  achieved: boolean;
}

function getNextMlmGoal(structure?: TeamStructureData): NextGoal | null {
  if (!structure?.requirements) return null;
  const { teamLeader, assistantManager, manager, zonalHead, nationalHead } =
    structure.requirements;

  const steps: NextGoal[] = [
    {
      title: 'Team Leader',
      metricLabel: 'direct active members',
      ...teamLeader,
    },
    {
      title: 'Assistant Manager',
      metricLabel: 'team leaders',
      ...assistantManager,
    },
    {
      title: 'Manager',
      metricLabel: 'assistant managers',
      ...manager,
    },
    {
      title: 'Zonal Head',
      metricLabel: 'managers',
      ...zonalHead,
    },
    {
      title: 'National Head Promoter',
      metricLabel: 'zonal heads',
      ...nationalHead,
    },
  ];

  const next = steps.find((step) => !step.achieved);
  return next ?? steps[steps.length - 1];
}

interface MemberAvatarProps {
  member: FlattenedReferralNode;
  size?: number;
}

function MemberAvatar({
  member,
  size = 44,
}: MemberAvatarProps): React.ReactElement {
  const name = getMemberDisplayName(member);
  const initials = getInitials(name);
  const active = isActiveStatus(member.status);

  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: active ? colors.success.bg : colors.slate[100],
          borderColor: active ? colors.success.border : colors.slate[200],
        },
      ]}
    >
      {member.imageUrl ? (
        <Image
          source={{ uri: member.imageUrl }}
          style={{ width: size - 2, height: size - 2, borderRadius: (size - 2) / 2 }}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <Text
          style={[
            styles.avatarText,
            {
              fontSize: size >= 56 ? 20 : 15,
              color: active ? colors.success.text : colors.slate[600],
            },
          ]}
        >
          {initials}
        </Text>
      )}
    </View>
  );
}

interface DetailRowProps {
  label: string;
  value: string;
}

function DetailRow({ label, value }: DetailRowProps): React.ReactElement {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue} selectable numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

export default function TeamScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const [activeTab, setActiveTab] = useState<TeamTab>('direct');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedMember, setSelectedMember] =
    useState<FlattenedReferralNode | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const structureQuery = useQuery({
    queryKey: queryKeys.team.structure,
    queryFn: getTeamStructure,
    enabled: isAuthenticated && Boolean(user?.userId),
    staleTime: 60_000,
  });

  const treeQuery = useQuery({
    queryKey: queryKeys.team.referralTree,
    queryFn: getReferralTree,
    enabled: isAuthenticated && Boolean(user?.userId),
    staleTime: 60_000,
  });

  const downlineStatsQuery = useQuery({
    queryKey: [...queryKeys.dashboard.downlineStats7Days, 'alltime'],
    queryFn: () => getDownlineStats('alltime'),
    enabled: isAuthenticated && Boolean(user?.userId),
    staleTime: 60_000,
  });

  const allNodes = useMemo(
    () => flattenReferralTree(treeQuery.data?.directReferrals),
    [treeQuery.data?.directReferrals],
  );

  const counts = useMemo(() => {
    let direct = 0;
    let active = 0;
    for (const node of allNodes) {
      if (node.isDirect) direct += 1;
      if (isActiveStatus(node.status)) active += 1;
    }
    return { direct, total: allNodes.length, active };
  }, [allNodes]);

  const filteredMembers = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();

    return allNodes.filter((node) => {
      if (activeTab === 'direct' && !node.isDirect) {
        return false;
      }
      if (activeTab === 'active' && !isActiveStatus(node.status)) {
        return false;
      }

      if (statusFilter !== 'all') {
        const normalized = (node.status ?? 'free').trim().toLowerCase();
        if (normalized !== statusFilter) {
          return false;
        }
      }

      if (!trimmed) {
        return true;
      }

      const fullName = getMemberDisplayName(node).toLowerCase();
      const id = (node.userId ?? '').toLowerCase();
      const mobile = (node.mobile ?? '').replace(/\D/g, '');
      const queryDigits = trimmed.replace(/\D/g, '');

      return (
        fullName.includes(trimmed) ||
        id.includes(trimmed) ||
        (queryDigits.length > 0 && mobile.includes(queryDigits))
      );
    });
  }, [allNodes, activeTab, statusFilter, searchQuery]);

  const displayedMembers = useMemo(
    () => filteredMembers.slice(0, visibleCount),
    [filteredMembers, visibleCount],
  );

  const hasMore = displayedMembers.length < filteredMembers.length;

  const isRefreshing =
    structureQuery.isRefetching ||
    treeQuery.isRefetching ||
    downlineStatsQuery.isRefetching;

  const handleRefresh = (): void => {
    void Promise.allSettled([
      structureQuery.refetch(),
      treeQuery.refetch(),
      downlineStatsQuery.refetch(),
    ]);
  };

  const handleTabChange = (next: TeamTab): void => {
    setActiveTab(next);
    setVisibleCount(PAGE_SIZE);
  };

  const handleStatusChange = (next: StatusFilter): void => {
    setStatusFilter(next);
    setVisibleCount(PAGE_SIZE);
  };

  const handleSearchChange = (text: string): void => {
    setSearchQuery(text);
    setVisibleCount(PAGE_SIZE);
  };

  const handleClearFilters = (): void => {
    setSearchQuery('');
    setStatusFilter('all');
    setVisibleCount(PAGE_SIZE);
  };

  const handleLoadMore = (): void => {
    if (hasMore) {
      setVisibleCount((prev) => prev + PAGE_SIZE);
    }
  };

  const handleCopyMemberId = async (memberId: string): Promise<void> => {
    try {
      await Clipboard.setStringAsync(memberId);
      await notifySuccess();
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleOpenWhatsApp = async (member: FlattenedReferralNode): Promise<void> => {
    await tapLight();
    const url = buildWhatsAppLink(
      member.mobile,
      `Hi ${getMemberDisplayName(member)}, reaching out from YesITryMe!`,
    );
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      // Ignore if WhatsApp cannot be opened
    }
  };

  const nextGoal = useMemo(
    () => getNextMlmGoal(structureQuery.data),
    [structureQuery.data],
  );

  const stackOptions = {
    title: 'My Team',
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

  if (!isAuthenticated || !user) {
    return (
      <Screen
        scroll
        edges={['bottom']}
        offline={isOffline}
        contentContainerStyle={styles.gateContainer}
      >
        <Stack.Screen options={stackOptions} />
        <AuthGateCard
          title="View your team hierarchy"
          description="Sign in to track your MLM level progress, direct invites, and active downline members."
          icon={<Users size={24} color={colors.brand.solid} strokeWidth={2} />}
        />
      </Screen>
    );
  }

  const structure = structureQuery.data;
  const stats = downlineStatsQuery.data;
  const goalProgress = nextGoal
    ? Math.min(1, Math.max(0, nextGoal.current / Math.max(1, nextGoal.required)))
    : 0;

  const listHeader = (
    <View style={styles.headerStack}>
      {structureQuery.isLoading ? (
        <SkeletonCard showAvatar={false} lines={3} />
      ) : structureQuery.isError && !structure ? (
        <Card style={styles.inlineErrorCard}>
          <Text style={styles.inlineErrorText}>
            Could not load level progress: {extractApiError(structureQuery.error).message}
          </Text>
          <Button
            title="Retry"
            variant="outline"
            size="sm"
            onPress={() => {
              void structureQuery.refetch();
            }}
          />
        </Card>
      ) : structure ? (
        <GradientHeroCard variant="dark" rounded="xl">
          <View style={styles.mlmTopRow}>
            <View style={styles.mlmLevelInfo}>
              <View style={styles.mlmEyebrow}>
                <Award size={13} color="#FDBA94" strokeWidth={2.2} />
                <Text style={styles.mlmEyebrowText}>Current Level</Text>
              </View>
              <Text style={styles.mlmLevelTitle}>
                {structure.mlmLevel || 'Free'}
              </Text>
            </View>
            <Badge
              label={structure.isActiveMember ? 'Active Member' : 'Free Member'}
              tone={structure.isActiveMember ? 'success' : 'neutral'}
            />
          </View>

          {nextGoal ? (
            <View style={styles.goalSection}>
              <View style={styles.goalHeaderRow}>
                <Text style={styles.goalLabel} numberOfLines={1}>
                  {nextGoal.achieved
                    ? `${nextGoal.title} achieved`
                    : `Next: ${nextGoal.title}`}
                </Text>
                <Text style={styles.goalCount}>
                  {nextGoal.current} / {nextGoal.required}
                </Text>
              </View>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.round(goalProgress * 100)}%` },
                  ]}
                />
              </View>
              <Text style={styles.goalHint}>
                Requires {nextGoal.required} {nextGoal.metricLabel}
              </Text>
            </View>
          ) : null}

          <View style={styles.mlmGrid}>
            <View style={styles.mlmGridItem}>
              <Text style={styles.mlmGridValue}>
                {structure.directActiveMembers}
              </Text>
              <Text style={styles.mlmGridLabel}>Direct Active</Text>
            </View>
            <View style={styles.mlmGridItem}>
              <Text style={styles.mlmGridValue}>{structure.teamLeaders}</Text>
              <Text style={styles.mlmGridLabel}>Team Leaders</Text>
            </View>
            <View style={styles.mlmGridItem}>
              <Text style={styles.mlmGridValue}>
                {structure.assistantManagers}
              </Text>
              <Text style={styles.mlmGridLabel}>Asst. Mgrs</Text>
            </View>
            <View style={styles.mlmGridItem}>
              <Text style={styles.mlmGridValue}>{structure.managers}</Text>
              <Text style={styles.mlmGridLabel}>Managers</Text>
            </View>
            <View style={styles.mlmGridItem}>
              <Text style={styles.mlmGridValue}>{structure.zonalHeads}</Text>
              <Text style={styles.mlmGridLabel}>Zonal Heads</Text>
            </View>
          </View>
        </GradientHeroCard>
      ) : null}

      <View style={styles.summaryRow}>
        <Card style={styles.summaryCard}>
          <Text style={styles.summaryValue}>
            {treeQuery.isLoading ? '—' : counts.direct}
          </Text>
          <Text style={styles.summaryLabel}>Direct</Text>
        </Card>
        <Card style={styles.summaryCard}>
          <Text style={styles.summaryValue}>
            {treeQuery.isLoading ? '—' : counts.total}
          </Text>
          <Text style={styles.summaryLabel}>Total Team</Text>
        </Card>
        <Card style={styles.summaryCard}>
          <Text style={styles.summaryValue}>
            {treeQuery.isLoading ? '—' : counts.active}
          </Text>
          <Text style={styles.summaryLabel}>Active</Text>
        </Card>
      </View>

      {stats && stats.totalUniqueBuyers > 0 ? (
        <Card variant="inset" style={styles.buyerStatsBar}>
          <Text style={styles.buyerStatsText}>
            Active downline buyers: {stats.totalUniqueBuyers} ({stats.directBuyers}{' '}
            direct • {stats.indirectBuyers} indirect)
          </Text>
        </Card>
      ) : null}

      <SegmentedTabs
        value={activeTab}
        onChange={handleTabChange}
        size="sm"
        options={[
          { value: 'direct', label: 'Direct', badge: counts.direct },
          { value: 'all', label: 'My Team', badge: counts.total },
          { value: 'active', label: 'Active', badge: counts.active },
        ]}
      />

      <Input
        value={searchQuery}
        onChangeText={handleSearchChange}
        placeholder="Search by name, member ID, or mobile"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        leftIcon={<Search size={18} color={colors.slate[400]} strokeWidth={2} />}
        rightElement={
          searchQuery.length > 0 ? (
            <Pressable
              onPress={() => handleSearchChange('')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <X size={18} color={colors.slate[400]} strokeWidth={2} />
            </Pressable>
          ) : undefined
        }
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterChipsRow}
      >
        {STATUS_FILTERS.map((filter) => {
          const selected = statusFilter === filter.value;
          return (
            <Pressable
              key={filter.value}
              onPress={() => handleStatusChange(filter.value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[
                styles.filterChip,
                selected && styles.filterChipSelected,
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  selected && styles.filterChipTextSelected,
                ]}
              >
                {filter.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {!treeQuery.isLoading && !treeQuery.isError ? (
        <Text style={styles.resultCountText}>
          Showing {displayedMembers.length} of {filteredMembers.length}{' '}
          {filteredMembers.length === 1 ? 'member' : 'members'}
        </Text>
      ) : null}
    </View>
  );

  const listEmpty = treeQuery.isLoading ? (
    <SkeletonList count={4} lines={1} showHeaderBadge />
  ) : treeQuery.isError ? (
    <ErrorState
      title="Could not load team"
      message={extractApiError(treeQuery.error).message}
      onRetry={() => {
        void treeQuery.refetch();
      }}
    />
  ) : searchQuery.trim() || statusFilter !== 'all' ? (
    <EmptyState
      icon={<Search size={24} color={colors.slate[500]} strokeWidth={1.8} />}
      title="No matching members"
      description="Try adjusting your search query or status filter."
      actionLabel="Clear Filters"
      onAction={handleClearFilters}
    />
  ) : (
    <EmptyState
      icon={<Users size={26} color={colors.slate[500]} strokeWidth={1.8} />}
      title="No team members yet"
      description={
        activeTab === 'active'
          ? 'Members who activate their account will appear in this view.'
          : 'Share your invite code from Refer & Invite to build your team.'
      }
    />
  );

  const selectedWhatsApp = selectedMember
    ? buildWhatsAppLink(selectedMember.mobile)
    : null;

  return (
    <Screen edges={['bottom']} offline={isOffline}>
      <Stack.Screen options={stackOptions} />

      <FlatList
        data={treeQuery.isLoading || treeQuery.isError ? [] : displayedMembers}
        keyExtractor={(item) => item.userId}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={
          hasMore ? (
            <Button
              title={`Load More (${filteredMembers.length - displayedMembers.length} left)`}
              variant="outline"
              fullWidth
              style={styles.loadMoreButton}
              onPress={handleLoadMore}
            />
          ) : undefined
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        onEndReachedThreshold={0.4}
        onEndReached={handleLoadMore}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            colors={[colors.brand.solid]}
            tintColor={colors.brand.solid}
          />
        }
        renderItem={({ item }) => {
          const displayName = getMemberDisplayName(item);
          return (
            <Pressable
              onPress={() => {
                setCopiedId(false);
                setSelectedMember(item);
              }}
              accessibilityRole="button"
              accessibilityLabel={`View details for ${displayName}`}
              style={({ pressed }) => [
                styles.memberCard,
                pressed && styles.memberCardPressed,
              ]}
            >
              <MemberAvatar member={item} />

              <View style={styles.memberBody}>
                <View style={styles.memberTitleRow}>
                  <Text style={styles.memberName} numberOfLines={1}>
                    {displayName}
                  </Text>
                  <Badge
                    label={item.isDirect ? 'Direct' : `L${item.depth}`}
                    tone={item.isDirect ? 'accent' : 'info'}
                    style={styles.levelChip}
                  />
                </View>

                <Text style={styles.memberSub} numberOfLines={1}>
                  ID: {item.userId}
                  {item.totalSubtreeCount > 0
                    ? ` • ${item.totalSubtreeCount} in team`
                    : ''}
                </Text>

                <View style={styles.memberMetaRow}>
                  <Badge
                    label={formatStatusLabel(item.status)}
                    tone={statusTone(item.status)}
                    style={styles.statusChip}
                  />
                  {item.createdAt ? (
                    <Text style={styles.joinDate}>
                      Joined {formatMemberDate(item.createdAt)}
                    </Text>
                  ) : null}
                </View>
              </View>

              <ChevronRight size={18} color={colors.slate[400]} strokeWidth={2} />
            </Pressable>
          );
        }}
      />

      <BottomSheet
        visible={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        title={selectedMember ? getMemberDisplayName(selectedMember) : 'Member'}
        subtitle={selectedMember ? `ID: ${selectedMember.userId}` : undefined}
        footer={
          selectedMember ? (
            <View style={styles.sheetActions}>
              <Button
                title={copiedId ? 'ID Copied' : 'Copy ID'}
                variant="secondary"
                style={styles.sheetActionBtn}
                leftIcon={
                  copiedId ? (
                    <Check size={16} color={colors.success.solid} strokeWidth={2.4} />
                  ) : (
                    <Copy size={16} color={colors.slate[700]} strokeWidth={2} />
                  )
                }
                onPress={() => {
                  void handleCopyMemberId(selectedMember.userId);
                }}
              />
              {selectedWhatsApp ? (
                <Button
                  title="WhatsApp"
                  variant="primary"
                  style={[styles.sheetActionBtn, styles.whatsappBtn]}
                  leftIcon={
                    <MessageCircle
                      size={16}
                      color={colors.white}
                      strokeWidth={2.2}
                    />
                  }
                  onPress={() => {
                    void handleOpenWhatsApp(selectedMember);
                  }}
                />
              ) : null}
            </View>
          ) : undefined
        }
      >
        {selectedMember ? (
          <View style={styles.sheetBody}>
            <View style={styles.sheetHero}>
              <MemberAvatar member={selectedMember} size={60} />
              <View style={styles.sheetBadges}>
                <Badge
                  label={formatStatusLabel(selectedMember.status)}
                  tone={statusTone(selectedMember.status)}
                />
                <Badge
                  label={
                    selectedMember.isDirect
                      ? 'Direct Referral'
                      : `Level ${selectedMember.depth}`
                  }
                  tone={selectedMember.isDirect ? 'accent' : 'info'}
                />
              </View>
            </View>

            <View style={styles.sheetDetailsCard}>
              <DetailRow label="Member ID" value={selectedMember.userId} />
              <DetailRow
                label="Status"
                value={formatStatusLabel(selectedMember.status)}
              />
              <DetailRow
                label="Activation Date"
                value={formatMemberDate(selectedMember.activationDate)}
              />
              <DetailRow
                label="Joined On"
                value={formatMemberDate(selectedMember.createdAt)}
              />
              {selectedMember.mobile ? (
                <DetailRow label="Mobile" value={selectedMember.mobile} />
              ) : null}
              <DetailRow
                label="Direct Sub-referrals"
                value={String(selectedMember.directSubCount)}
              />
              <DetailRow
                label="Total Sub-team"
                value={String(selectedMember.totalSubtreeCount)}
              />
            </View>
          </View>
        ) : null}
      </BottomSheet>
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
  headerStack: {
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  inlineErrorCard: {
    gap: spacing.sm,
  },
  inlineErrorText: {
    ...typography.caption,
    color: colors.danger.text,
  },
  mlmTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  mlmLevelInfo: {
    flex: 1,
    gap: spacing.xxs,
  },
  mlmEyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  mlmEyebrowText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 14,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: '#FDBA94',
  },
  mlmLevelTitle: {
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
    color: colors.white,
  },
  goalSection: {
    marginTop: spacing.lg,
    gap: spacing.xs,
  },
  goalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  goalLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.slate[200],
    flex: 1,
  },
  goalCount: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 8,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.full,
    backgroundColor: colors.brand.accent,
  },
  goalHint: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.slate[400],
  },
  mlmGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
    gap: spacing.sm,
  },
  mlmGridItem: {
    minWidth: '17%',
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  mlmGridValue: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  mlmGridLabel: {
    fontFamily: fonts.regular,
    fontSize: 10,
    lineHeight: 13,
    color: colors.slate[300],
    textAlign: 'center',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  summaryCard: {
    flex: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    gap: 2,
    ...shadows.subtle,
  },
  summaryValue: {
    fontFamily: fonts.bold,
    fontSize: 19,
    lineHeight: 24,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: {
    ...typography.caption,
    color: colors.text.muted,
  },
  buyerStatsBar: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  buyerStatsText: {
    ...typography.caption,
    color: colors.text.secondary,
    textAlign: 'center',
    fontFamily: fonts.medium,
  },
  filterChipsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.full,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipSelected: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.solid,
  },
  filterChipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.slate[600],
  },
  filterChipTextSelected: {
    fontFamily: fonts.semiBold,
    color: colors.brand.solid,
  },
  resultCountText: {
    ...typography.caption,
    color: colors.text.muted,
  },
  separator: {
    height: spacing.sm + 2,
  },
  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    ...shadows.subtle,
  },
  memberCardPressed: {
    backgroundColor: colors.slate[50],
  },
  avatar: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarText: {
    fontFamily: fonts.bold,
  },
  memberBody: {
    flex: 1,
    gap: 3,
  },
  memberTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  memberName: {
    ...typography.bodyMedium,
    fontFamily: fonts.semiBold,
    flexShrink: 1,
  },
  levelChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
  },
  memberSub: {
    ...typography.caption,
    color: colors.text.secondary,
  },
  memberMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: 2,
  },
  statusChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
  },
  joinDate: {
    ...typography.caption,
    fontSize: 11,
    color: colors.text.muted,
  },
  loadMoreButton: {
    marginTop: spacing.lg,
  },
  sheetBody: {
    gap: spacing.lg,
  },
  sheetHero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  sheetBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
    flex: 1,
  },
  sheetDetailsCard: {
    backgroundColor: colors.slate[50],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  detailLabel: {
    ...typography.label,
    color: colors.text.muted,
  },
  detailValue: {
    ...typography.bodyMedium,
    fontSize: 14,
    lineHeight: 20,
    flexShrink: 1,
    textAlign: 'right',
  },
  sheetActions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  sheetActionBtn: {
    flex: 1,
  },
  whatsappBtn: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
});
