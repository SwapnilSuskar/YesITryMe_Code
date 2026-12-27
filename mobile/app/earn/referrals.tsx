import React, { useMemo, useState } from 'react';
import {
  Linking,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Stack, router, type Href } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import {
  Check,
  ChevronRight,
  Copy,
  MessageCircle,
  QrCode,
  Share2,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Button,
  Card,
  GradientHeroCard,
  Screen,
  SectionHeader,
} from '@/components/ui';
import {
  buildWhatsAppShareUrl,
  flattenReferralTree,
  getReferralLink,
  getReferralTree,
  isActiveStatus,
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
import { notifySuccess, tapLight } from '@/utils/haptics';

type CopiedTarget = 'code' | 'link' | null;

const HOW_IT_WORKS_STEPS = [
  {
    number: '1',
    title: 'Share your invite code or QR',
    description:
      'Send your personal referral link via WhatsApp, system share, or let a friend scan your QR code.',
  },
  {
    number: '2',
    title: 'They register with your ID',
    description:
      'Your sponsor ID fills in automatically when someone joins through your invite link.',
  },
  {
    number: '3',
    title: 'Track your community',
    description:
      'View direct invites, team hierarchy, and member activity anytime in My Team.',
  },
] as const;

export default function ReferralsScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const [copiedTarget, setCopiedTarget] = useState<CopiedTarget>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const referralCode = user?.referralCode?.trim() || user?.userId || '';
  const referralLink = useMemo(
    () => getReferralLink(user?.referralLink, user?.referralCode, user?.userId),
    [user?.referralLink, user?.referralCode, user?.userId],
  );

  const shareMessage = useMemo(
    () =>
      `Join me on YesITryMe using my referral code ${referralCode}.\nSign up here: ${referralLink}`,
    [referralCode, referralLink],
  );

  const treeQuery = useQuery({
    queryKey: queryKeys.team.referralTree,
    queryFn: getReferralTree,
    enabled: isAuthenticated && Boolean(user?.userId),
    staleTime: 60_000,
  });

  const stats = useMemo(() => {
    const direct = treeQuery.data?.directReferrals ?? [];
    const flattened = flattenReferralTree(direct);
    const activeDirect = direct.filter((node) => isActiveStatus(node.status)).length;
    return {
      directCount: direct.length,
      totalTeamCount: flattened.length,
      activeDirectCount: activeDirect,
    };
  }, [treeQuery.data]);

  const handleCopy = async (target: 'code' | 'link', value: string): Promise<void> => {
    if (!value) return;
    try {
      await Clipboard.setStringAsync(value);
      await notifySuccess();
      setCopiedTarget(target);
      setShareFeedback(null);
      setTimeout(() => {
        setCopiedTarget((prev) => (prev === target ? null : prev));
      }, 2000);
    } catch {
      setShareFeedback('Could not copy to clipboard. Please copy manually.');
    }
  };

  const handleSystemShare = async (): Promise<void> => {
    await tapLight();
    setShareFeedback(null);
    try {
      await Share.share({
        title: 'Invite to YesITryMe',
        message: shareMessage,
      });
    } catch {
      setShareFeedback('Unable to open the share sheet right now.');
    }
  };

  const handleWhatsAppShare = async (): Promise<void> => {
    await tapLight();
    setShareFeedback(null);
    const waUrl = buildWhatsAppShareUrl(shareMessage);
    try {
      const canOpen = await Linking.canOpenURL(waUrl);
      if (canOpen) {
        await Linking.openURL(waUrl);
        return;
      }
      await Share.share({
        title: 'Invite to YesITryMe',
        message: shareMessage,
      });
    } catch {
      try {
        await Share.share({
          title: 'Invite to YesITryMe',
          message: shareMessage,
        });
      } catch {
        setShareFeedback('Could not open WhatsApp or the share sheet.');
      }
    }
  };

  const stackOptions = {
    title: 'Refer & Invite',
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
          title="Share your invite link"
          description="Sign in to access your personal referral code, QR code, and invite stats."
          icon={<UserPlus size={24} color={colors.brand.solid} strokeWidth={2} />}
        />
      </Screen>
    );
  }

  return (
    <Screen
      scroll
      edges={['bottom']}
      offline={isOffline}
      refreshing={treeQuery.isRefetching}
      onRefresh={() => {
        void treeQuery.refetch();
      }}
      contentContainerStyle={styles.container}
    >
      <Stack.Screen options={stackOptions} />

      <GradientHeroCard variant="brand" rounded="xl">
        <View style={styles.heroTopRow}>
          <View style={styles.heroEyebrowPill}>
            <UserPlus size={13} color={colors.white} strokeWidth={2.2} />
            <Text style={styles.heroEyebrowText}>Member Invite Code</Text>
          </View>
        </View>

        <Text style={styles.heroLabel}>Share this code with friends</Text>

        <Pressable
          onPress={() => {
            void handleCopy('code', referralCode);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Copy referral code ${referralCode}`}
          style={({ pressed }) => [
            styles.codeBox,
            pressed && styles.codeBoxPressed,
          ]}
        >
          <Text style={styles.codeValue} selectable numberOfLines={1}>
            {referralCode}
          </Text>
          <View style={styles.codeCopyPill}>
            {copiedTarget === 'code' ? (
              <>
                <Check size={14} color={colors.white} strokeWidth={2.5} />
                <Text style={styles.codeCopyText}>Copied</Text>
              </>
            ) : (
              <>
                <Copy size={14} color={colors.white} strokeWidth={2.2} />
                <Text style={styles.codeCopyText}>Copy</Text>
              </>
            )}
          </View>
        </Pressable>

        <View style={styles.heroStatsRow}>
          <View style={styles.heroStatItem}>
            <Text style={styles.heroStatValue}>
              {treeQuery.isLoading ? '—' : stats.directCount}
            </Text>
            <Text style={styles.heroStatLabel}>Direct Invites</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatItem}>
            <Text style={styles.heroStatValue}>
              {treeQuery.isLoading ? '—' : stats.totalTeamCount}
            </Text>
            <Text style={styles.heroStatLabel}>Total Team</Text>
          </View>
          <View style={styles.heroStatDivider} />
          <View style={styles.heroStatItem}>
            <Text style={styles.heroStatValue}>
              {treeQuery.isLoading ? '—' : stats.activeDirectCount}
            </Text>
            <Text style={styles.heroStatLabel}>Active Direct</Text>
          </View>
        </View>
      </GradientHeroCard>

      <Card style={styles.qrCard}>
        <View style={styles.qrHeader}>
          <View style={styles.qrIconBadge}>
            <QrCode size={18} color={colors.brand.solid} strokeWidth={2} />
          </View>
          <View style={styles.qrHeaderText}>
            <Text style={styles.qrTitle}>Scan to Join</Text>
            <Text style={styles.qrSubtitle}>
              Friends can scan this QR code to sign up under your ID
            </Text>
          </View>
        </View>

        <View style={styles.qrFrame}>
          <QRCode
            value={referralLink}
            size={188}
            color={colors.slate[900]}
            backgroundColor={colors.white}
            ecl="M"
          />
        </View>

        <View style={styles.linkPreview}>
          <Text style={styles.linkText} numberOfLines={2} selectable>
            {referralLink}
          </Text>
        </View>

        <View style={styles.actionRow}>
          <Button
            title={copiedTarget === 'link' ? 'Link Copied' : 'Copy Link'}
            variant="secondary"
            size="md"
            style={styles.actionButton}
            leftIcon={
              copiedTarget === 'link' ? (
                <Check size={17} color={colors.success.solid} strokeWidth={2.4} />
              ) : (
                <Copy size={17} color={colors.slate[700]} strokeWidth={2} />
              )
            }
            onPress={() => {
              void handleCopy('link', referralLink);
            }}
          />
          <Button
            title="Share"
            variant="outline"
            size="md"
            style={styles.actionButton}
            leftIcon={
              <Share2 size={17} color={colors.brand.solid} strokeWidth={2} />
            }
            onPress={() => {
              void handleSystemShare();
            }}
          />
        </View>

        <Button
          title="Share via WhatsApp"
          variant="primary"
          fullWidth
          style={styles.whatsappButton}
          leftIcon={
            <MessageCircle size={18} color={colors.white} strokeWidth={2.2} />
          }
          onPress={() => {
            void handleWhatsAppShare();
          }}
        />

        {shareFeedback ? (
          <Text style={styles.feedbackText}>{shareFeedback}</Text>
        ) : null}
      </Card>

      <View style={styles.quickLinksRow}>
        <Pressable
          onPress={() => router.push('/earn/team' as Href)}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.quickLinkCard,
            pressed && styles.quickLinkPressed,
          ]}
        >
          <View style={[styles.quickLinkIcon, { backgroundColor: colors.info.bg }]}>
            <Users size={18} color={colors.info.solid} strokeWidth={2} />
          </View>
          <Text style={styles.quickLinkTitle}>My Team</Text>
          <Text style={styles.quickLinkSubtitle}>View hierarchy</Text>
          <ChevronRight
            size={16}
            color={colors.slate[400]}
            style={styles.quickLinkChevron}
          />
        </Pressable>

        <Pressable
          onPress={() => router.push('/earn/leaderboard' as Href)}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.quickLinkCard,
            pressed && styles.quickLinkPressed,
          ]}
        >
          <View
            style={[styles.quickLinkIcon, { backgroundColor: colors.pending.bg }]}
          >
            <Trophy size={18} color={colors.pending.solid} strokeWidth={2} />
          </View>
          <Text style={styles.quickLinkTitle}>Leaderboard</Text>
          <Text style={styles.quickLinkSubtitle}>Community top 3</Text>
          <ChevronRight
            size={16}
            color={colors.slate[400]}
            style={styles.quickLinkChevron}
          />
        </Pressable>
      </View>

      <View style={styles.howSection}>
        <SectionHeader
          eyebrow="Simple Steps"
          title="How invitations work"
        />

        <Card style={styles.stepsCard}>
          {HOW_IT_WORKS_STEPS.map((step, index) => (
            <View key={step.number}>
              <View style={styles.stepRow}>
                <View style={styles.stepCircle}>
                  <Text style={styles.stepNumber}>{step.number}</Text>
                </View>
                <View style={styles.stepBody}>
                  <Text style={styles.stepTitle}>{step.title}</Text>
                  <Text style={styles.stepDescription}>{step.description}</Text>
                </View>
              </View>
              {index < HOW_IT_WORKS_STEPS.length - 1 ? (
                <View style={styles.stepDivider} />
              ) : null}
            </View>
          ))}
        </Card>
      </View>

      <Text style={styles.complianceNote}>
        Referral tracking records registrations made with your invite code.
        Participation does not guarantee any earnings.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gateContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  container: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  heroEyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  heroEyebrowText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.white,
  },
  heroLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255, 255, 255, 0.86)',
    marginBottom: spacing.xs + 2,
  },
  codeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: 'rgba(15, 23, 42, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.26)',
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  codeBoxPressed: {
    opacity: 0.86,
  },
  codeValue: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: 1,
    color: colors.white,
  },
  codeCopyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.full,
  },
  codeCopyText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.white,
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.xl,
    paddingTop: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.24)',
  },
  heroStatItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  heroStatValue: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 24,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  heroStatLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(255, 255, 255, 0.8)',
  },
  heroStatDivider: {
    width: StyleSheet.hairlineWidth,
    height: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  qrCard: {
    alignItems: 'center',
    gap: spacing.lg,
  },
  qrHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  qrIconBadge: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrHeaderText: {
    flex: 1,
    gap: 2,
  },
  qrTitle: {
    ...typography.subheading,
  },
  qrSubtitle: {
    ...typography.caption,
    color: colors.text.muted,
  },
  qrFrame: {
    padding: spacing.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.slate[200],
    ...shadows.subtle,
  },
  linkPreview: {
    width: '100%',
    backgroundColor: colors.slate[50],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  linkText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  actionRow: {
    width: '100%',
    flexDirection: 'row',
    gap: spacing.md,
  },
  actionButton: {
    flex: 1,
  },
  whatsappButton: {
    backgroundColor: '#059669',
    borderColor: '#059669',
  },
  feedbackText: {
    ...typography.caption,
    color: colors.danger.text,
    textAlign: 'center',
  },
  quickLinksRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  quickLinkCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    position: 'relative',
    gap: spacing.xs,
    ...shadows.subtle,
  },
  quickLinkPressed: {
    backgroundColor: colors.slate[50],
  },
  quickLinkIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xxs,
  },
  quickLinkTitle: {
    ...typography.bodyMedium,
    fontFamily: fonts.semiBold,
  },
  quickLinkSubtitle: {
    ...typography.caption,
  },
  quickLinkChevron: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
  },
  howSection: {
    gap: spacing.md,
  },
  stepsCard: {
    gap: 0,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  stepNumber: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.brand.solid,
  },
  stepBody: {
    flex: 1,
    gap: 2,
  },
  stepTitle: {
    ...typography.bodyMedium,
    fontFamily: fonts.semiBold,
  },
  stepDescription: {
    ...typography.caption,
    color: colors.text.secondary,
    lineHeight: 18,
  },
  stepDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: spacing.md,
    marginLeft: 40,
  },
  complianceNote: {
    ...typography.caption,
    color: colors.text.muted,
    textAlign: 'center',
    paddingHorizontal: spacing.md,
    lineHeight: 18,
  },
});
