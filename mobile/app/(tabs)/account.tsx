import React, { useState } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import {
  Bell,
  ChevronRight,
  CreditCard,
  FileText,
  HelpCircle,
  History,
  LogOut,
  Mail,
  Network,
  PackageCheck,
  PlaySquare,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Trophy,
  User,
  UserCheck,
  Users,
} from 'lucide-react-native';

import {
  Badge,
  BrandLogo,
  Button,
  Card,
  GradientHeroCard,
  ListRow,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { getKycStatus } from '@/services/accountApi';
import { queryKeys } from '@/services/queries';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  spacing,
  statusTone,
  typography,
  type StatusTone,
} from '@/theme/tokens';
import { tapLight } from '@/utils/haptics';

function navigateTo(path: string): void {
  void tapLight();
  router.push(path as Href);
}

function getInitials(firstName?: string, lastName?: string, userId?: string): string {
  const f = firstName?.trim()?.[0] ?? '';
  const l = lastName?.trim()?.[0] ?? '';
  const combined = `${f}${l}`.toUpperCase();
  if (combined) {
    return combined;
  }
  return (userId?.trim()?.slice(0, 2) || 'YM').toUpperCase();
}

function formatMemberStatus(status: string): string {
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

function getKycBadge(status?: string | null): { label: string; tone: StatusTone } {
  switch (status) {
    case 'approved':
      return { label: 'Approved', tone: 'success' };
    case 'pending':
      return { label: 'Pending', tone: 'pending' };
    case 'rejected':
      return { label: 'Rejected', tone: 'danger' };
    default:
      return { label: 'Not Submitted', tone: 'neutral' };
  }
}

export default function AccountScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const logout = useAuthStore((state) => state.logout);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const [signingOut, setSigningOut] = useState(false);

  const kycQuery = useQuery({
    queryKey: queryKeys.kyc.status,
    queryFn: getKycStatus,
    enabled: Boolean(isAuthenticated && user),
    staleTime: 60_000,
  });

  const handleRefresh = (): void => {
    if (isAuthenticated && user) {
      void kycQuery.refetch();
    }
  };

  const executeSignOut = (): void => {
    setSigningOut(true);
    void logout()
      .then(() => {
        router.replace('/(tabs)');
      })
      .finally(() => {
        setSigningOut(false);
      });
  };

  const handleSignOutPress = (): void => {
    void tapLight();
    if (Platform.OS === 'web') {
      const confirmed =
        typeof window !== 'undefined' && typeof window.confirm === 'function'
          ? window.confirm('Are you sure you want to log out of your YesITryMe account?')
          : true;
      if (confirmed) {
        executeSignOut();
      }
      return;
    }

    Alert.alert(
      'Log Out',
      'Are you sure you want to log out of your YesITryMe account?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: executeSignOut,
        },
      ],
    );
  };

  if (!isAuthenticated || !user) {
    return (
      <Screen
        scroll
        edges={[]}
        offline={isOffline}
        contentContainerStyle={styles.container}
      >
        <GradientHeroCard variant="brand" contentStyle={styles.guestHero}>
          <View style={styles.guestLogoWrap}>
            <BrandLogo size={42} />
          </View>
          <Text style={styles.guestHeroTitle}>Welcome to YesITryMe</Text>
          <Text style={styles.guestHeroSubtitle}>
            Sign in to access your Digital ID Card, KYC verification, nominee
            details, orders, and account activity.
          </Text>
          <View style={styles.guestButtonRow}>
            <Button
              title="Sign In"
              variant="secondary"
              style={styles.guestHeroButton}
              onPress={() => navigateTo('/(auth)/login')}
            />
            <Button
              title="Create Account"
              variant="ghost"
              style={styles.guestOutlineButton}
              onPress={() => navigateTo('/(auth)/signup')}
            />
          </View>
        </GradientHeroCard>

        <View style={styles.section}>
          <SectionHeader eyebrow="Explore" title="Info & Support" />
          <Card padded={false} style={styles.groupedCard}>
            <ListRow
              title="Leaderboard"
              subtitle="Community top performers"
              icon={<Trophy size={19} color={colors.warning.solid} strokeWidth={2} />}
              iconBg={colors.warning.bg}
              iconBorder={colors.warning.border}
              onPress={() => navigateTo('/earn/leaderboard')}
              divider
            />
            <ListRow
              title="Contact Us"
              subtitle="Email, phone, and support form"
              icon={<Mail size={19} color={colors.info.solid} strokeWidth={2} />}
              iconBg={colors.info.bg}
              iconBorder={colors.info.border}
              onPress={() => navigateTo('/info/contact')}
              divider
            />
            <ListRow
              title="FAQ"
              subtitle="Common questions answered"
              icon={<HelpCircle size={19} color={colors.brand.solid} strokeWidth={2} />}
              iconBg={colors.brand.softBg}
              iconBorder={colors.brand.softBorder}
              onPress={() => navigateTo('/info/faq')}
              divider
            />
            <ListRow
              title="Terms & Conditions"
              subtitle="Platform rules and legal agreement"
              icon={<FileText size={19} color={colors.slate[700]} strokeWidth={2} />}
              iconBg={colors.slate[100]}
              iconBorder={colors.slate[200]}
              onPress={() => navigateTo('/info/terms')}
              divider
            />
            <ListRow
              title="Privacy Policy"
              subtitle="How we protect your information"
              icon={<ShieldCheck size={19} color={colors.success.solid} strokeWidth={2} />}
              iconBg={colors.success.bg}
              iconBorder={colors.success.border}
              onPress={() => navigateTo('/info/privacy')}
            />
          </Card>
        </View>

        <Text style={styles.versionFooter}>YesITryMe • Version 1.0.0</Text>
      </Screen>
    );
  }

  const fullName = `${user.firstName} ${user.lastName}`.trim() || user.userId;
  const initials = getInitials(user.firstName, user.lastName, user.userId);
  const kycBadge = kycQuery.isLoading
    ? undefined
    : getKycBadge(kycQuery.data?.status ?? null);

  return (
    <Screen
      scroll
      edges={[]}
      offline={isOffline}
      refreshing={kycQuery.isRefetching}
      onRefresh={handleRefresh}
      contentContainerStyle={styles.container}
    >
      <GradientHeroCard
        variant="brand"
        onPress={() => navigateTo('/account/profile')}
        accessibilityLabel={`${fullName}, ID ${user.userId}. Tap to view and edit profile.`}
        contentStyle={styles.profileHero}
      >
        <View style={styles.profileTopRow}>
          <View style={styles.avatarRing}>
            {user.imageUrl ? (
              <Image
                source={{ uri: user.imageUrl }}
                style={styles.avatarImage}
                contentFit="cover"
                transition={200}
              />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitials}>{initials}</Text>
              </View>
            )}
          </View>

          <View style={styles.heroIdentity}>
            <Text style={styles.heroName} numberOfLines={1}>
              {fullName}
            </Text>
            <Text style={styles.heroUserId} numberOfLines={1}>
              ID: {user.userId}
            </Text>
            <View style={styles.heroBadgeRow}>
              <Badge
                label={formatMemberStatus(user.status)}
                tone={statusTone(user.status)}
                style={styles.heroBadge}
              />
              {user.mlmLevel ? (
                <View style={styles.levelPill}>
                  <Text style={styles.levelPillText} numberOfLines={1}>
                    {user.mlmLevel}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.heroChevronWrap}>
            <ChevronRight size={20} color={colors.white} strokeWidth={2.4} />
          </View>
        </View>

        <View style={styles.heroFooter}>
          <Text style={styles.heroFooterText}>
            Tap to view profile details or update your photo
          </Text>
        </View>
      </GradientHeroCard>

      <View style={styles.section}>
        <SectionHeader eyebrow="Verification" title="Identity & Compliance" />
        <Card padded={false} style={styles.groupedCard}>
          <ListRow
            title="Edit Profile & Photo"
            subtitle="View account details and update photo"
            icon={<User size={19} color={colors.brand.solid} strokeWidth={2} />}
            iconBg={colors.brand.softBg}
            iconBorder={colors.brand.softBorder}
            onPress={() => navigateTo('/account/profile')}
            divider
          />
          <ListRow
            title="Digital ID Card"
            subtitle="Member card with verification QR code"
            icon={<CreditCard size={19} color={colors.info.solid} strokeWidth={2} />}
            iconBg={colors.info.bg}
            iconBorder={colors.info.border}
            onPress={() => navigateTo('/account/id-card')}
            divider
          />
          <ListRow
            title="KYC Verification"
            subtitle="Bank details and document verification"
            icon={<ShieldCheck size={19} color={colors.success.solid} strokeWidth={2} />}
            iconBg={colors.success.bg}
            iconBorder={colors.success.border}
            badge={kycBadge}
            onPress={() => navigateTo('/account/kyc')}
            divider
          />
          <ListRow
            title="Nominee Details"
            subtitle="Designate a blood-relation nominee"
            icon={<UserCheck size={19} color={colors.warning.solid} strokeWidth={2} />}
            iconBg={colors.warning.bg}
            iconBorder={colors.warning.border}
            onPress={() => navigateTo('/account/nominee')}
          />
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader eyebrow="Records" title="Activity & Network" />
        <Card padded={false} style={styles.groupedCard}>
          <ListRow
            title="My Orders"
            subtitle="Track shop orders and deliveries"
            icon={<ShoppingBag size={19} color={colors.brand.solid} strokeWidth={2} />}
            iconBg={colors.brand.softBg}
            iconBorder={colors.brand.softBorder}
            onPress={() => navigateTo('/shop/orders')}
            divider
          />
          <ListRow
            title="Existing Purchases"
            subtitle="Read-only record of past packages"
            icon={<PackageCheck size={19} color={colors.slate[700]} strokeWidth={2} />}
            iconBg={colors.slate[100]}
            iconBorder={colors.slate[200]}
            onPress={() => navigateTo('/account/purchases')}
            divider
          />
          <ListRow
            title="Recharge History"
            subtitle="Past mobile & utility recharges"
            icon={<Smartphone size={19} color={colors.info.solid} strokeWidth={2} />}
            iconBg={colors.info.bg}
            iconBorder={colors.info.border}
            onPress={() => navigateTo('/recharge/history')}
            divider
          />
          <ListRow
            title="Referral Link & QR"
            subtitle="Share your invite code with friends"
            icon={<Share2 size={19} color={colors.success.solid} strokeWidth={2} />}
            iconBg={colors.success.bg}
            iconBorder={colors.success.border}
            onPress={() => navigateTo('/earn/referrals')}
            divider
          />
          <ListRow
            title="My Team"
            subtitle="Direct referrals and network tree"
            icon={<Users size={19} color={colors.brand.solid} strokeWidth={2} />}
            iconBg={colors.brand.softBg}
            iconBorder={colors.brand.softBorder}
            onPress={() => navigateTo('/earn/team')}
            divider
          />
          <ListRow
            title="Video Tasks"
            subtitle="Complete social earning activities"
            icon={<PlaySquare size={19} color={colors.danger.solid} strokeWidth={2} />}
            iconBg={colors.danger.bg}
            iconBorder={colors.danger.border}
            onPress={() => navigateTo('/earn/tasks')}
            divider
          />
          <ListRow
            title="Leaderboard"
            subtitle="Top community performers"
            icon={<Trophy size={19} color={colors.warning.solid} strokeWidth={2} />}
            iconBg={colors.warning.bg}
            iconBorder={colors.warning.border}
            onPress={() => navigateTo('/earn/leaderboard')}
            divider
          />
          <ListRow
            title="Notifications"
            subtitle="Updates, alerts, and announcements"
            icon={<Bell size={19} color={colors.info.solid} strokeWidth={2} />}
            iconBg={colors.info.bg}
            iconBorder={colors.info.border}
            onPress={() => navigateTo('/notifications')}
          />
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader eyebrow="Help" title="Support & Legal" />
        <Card padded={false} style={styles.groupedCard}>
          <ListRow
            title="Contact Us"
            subtitle="Email, phone, and inquiry form"
            icon={<Mail size={19} color={colors.info.solid} strokeWidth={2} />}
            iconBg={colors.info.bg}
            iconBorder={colors.info.border}
            onPress={() => navigateTo('/info/contact')}
            divider
          />
          <ListRow
            title="FAQ"
            subtitle="Answers to 14 common questions"
            icon={<HelpCircle size={19} color={colors.brand.solid} strokeWidth={2} />}
            iconBg={colors.brand.softBg}
            iconBorder={colors.brand.softBorder}
            onPress={() => navigateTo('/info/faq')}
            divider
          />
          <ListRow
            title="Terms & Conditions"
            subtitle="Usage rules and disclosures"
            icon={<FileText size={19} color={colors.slate[700]} strokeWidth={2} />}
            iconBg={colors.slate[100]}
            iconBorder={colors.slate[200]}
            onPress={() => navigateTo('/info/terms')}
            divider
          />
          <ListRow
            title="Privacy Policy"
            subtitle="Data collection and security"
            icon={<Network size={19} color={colors.success.solid} strokeWidth={2} />}
            iconBg={colors.success.bg}
            iconBorder={colors.success.border}
            onPress={() => navigateTo('/info/privacy')}
          />
        </Card>
      </View>

      <Card padded={false} style={styles.groupedCard}>
        <ListRow
          title={signingOut ? 'Logging Out...' : 'Logout'}
          subtitle="Sign out from this device"
          icon={<LogOut size={19} color={colors.danger.solid} strokeWidth={2} />}
          destructive
          disabled={signingOut}
          showChevron={false}
          onPress={handleSignOutPress}
        />
      </Card>

      <View style={styles.footerMeta}>
        <History size={13} color={colors.slate[400]} strokeWidth={2} />
        <Text style={styles.versionFooter}>YesITryMe Mobile • v1.0.0</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  guestHero: {
    alignItems: 'center',
    padding: spacing.xl,
    gap: spacing.md,
  },
  guestLogoWrap: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  guestHeroTitle: {
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
    color: colors.white,
    textAlign: 'center',
  },
  guestHeroSubtitle: {
    ...typography.body,
    color: 'rgba(255, 255, 255, 0.9)',
    textAlign: 'center',
  },
  guestButtonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
    marginTop: spacing.xs,
  },
  guestHeroButton: {
    flex: 1,
    backgroundColor: colors.white,
    borderColor: colors.white,
  },
  guestOutlineButton: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderColor: 'rgba(255, 255, 255, 0.45)',
  },
  profileHero: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  profileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatarRing: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    padding: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: radius.full,
    backgroundColor: colors.white,
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    borderRadius: radius.full,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.brand.solid,
  },
  heroIdentity: {
    flex: 1,
    gap: 3,
  },
  heroName: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 25,
    color: colors.white,
  },
  heroUserId: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255, 255, 255, 0.88)',
    fontVariant: ['tabular-nums'],
  },
  heroBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  heroBadge: {
    paddingVertical: 3,
  },
  levelPill: {
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  levelPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.white,
  },
  heroChevronWrap: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.22)',
    paddingTop: spacing.sm,
  },
  heroFooterText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(255, 255, 255, 0.82)',
  },
  section: {
    gap: spacing.sm,
  },
  groupedCard: {
    overflow: 'hidden',
  },
  footerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingTop: spacing.xs,
  },
  versionFooter: {
    ...typography.caption,
    color: colors.slate[400],
    textAlign: 'center',
  },
});
