import React, { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import {
  Check,
  Copy,
  Share2,
  ShieldCheck,
} from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  BrandLogo,
  Button,
  Card,
  GradientHeroCard,
  Screen,
} from '@/components/ui';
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

function getInitials(firstName?: string, lastName?: string, userId?: string): string {
  const combined = `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase();
  return combined || (userId?.slice(0, 2) || 'YM').toUpperCase();
}

function formatStatus(status: string): string {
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

function formatJoinDate(value?: string | null): string {
  if (!value) {
    return '—';
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }
  return parsed.toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });
}

export default function IdCardScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const [copied, setCopied] = useState(false);

  const fullName = user
    ? `${user.firstName} ${user.lastName}`.trim() || user.userId
    : '';
  const location = user
    ? [user.city, user.state].filter(Boolean).join(', ') || 'India'
    : '';
  const statusLabel = user ? formatStatus(user.status) : '';

  const qrValue = user
    ? user.referralLink?.trim() ||
      `https://www.yesitryme.com/signup?referrer_code=${encodeURIComponent(
        user.referralCode || user.userId,
      )}`
    : 'https://www.yesitryme.com';

  const handleCopyId = async (): Promise<void> => {
    if (!user?.userId) return;
    await Clipboard.setStringAsync(user.userId);
    void notifySuccess();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async (): Promise<void> => {
    if (!user) return;
    void tapLight();
    const lines = [
      'YesITryMe Digital Member ID',
      `Name: ${fullName}`,
      `Member ID: ${user.userId}`,
      `Status: ${statusLabel}`,
      ...(user.mlmLevel ? [`Level: ${user.mlmLevel}`] : []),
      `Location: ${location}`,
      `Verify / Join: ${qrValue}`,
    ];
    try {
      await Share.share({
        message: lines.join('\n'),
        title: `YesITryMe ID - ${user.userId}`,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Digital ID Card',
          headerStyle: { backgroundColor: colors.white },
          headerTitleStyle: {
            fontFamily: fonts.semiBold,
            fontSize: 18,
            color: colors.text.primary,
          },
          headerShadowVisible: false,
          headerTintColor: colors.slate[900],
        }}
      />

      <Screen
        scroll
        edges={['bottom']}
        offline={isOffline}
        contentContainerStyle={styles.container}
      >
        {!isAuthenticated || !user ? (
          <AuthGateCard
            title="Sign in to view your Digital ID Card"
            description="Your verified YesITryMe member ID card with QR code is available after signing in."
          />
        ) : (
          <>
            <View style={styles.idCardShell}>
              <GradientHeroCard
                variant="brand"
                rounded="lg"
                padded={false}
                style={styles.heroNoShadow}
                contentStyle={styles.cardHeader}
              >
                <View style={styles.brandRow}>
                  <View style={styles.logoFrame}>
                    <BrandLogo size={32} />
                  </View>
                  <View style={styles.brandText}>
                    <Text style={styles.brandName}>YesITryMe</Text>
                    <Text style={styles.cardTag}>OFFICIAL MEMBER ID</Text>
                  </View>
                </View>

                <Badge
                  label={statusLabel}
                  tone={statusTone(user.status)}
                />
              </GradientHeroCard>

              <View style={styles.cardBody}>
                <View style={styles.identityRow}>
                  <View style={styles.photoFrame}>
                    {user.imageUrl ? (
                      <Image
                        source={{ uri: user.imageUrl }}
                        style={styles.photo}
                        contentFit="cover"
                        transition={200}
                      />
                    ) : (
                      <View style={styles.photoFallback}>
                        <Text style={styles.photoInitials}>
                          {getInitials(
                            user.firstName,
                            user.lastName,
                            user.userId,
                          )}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.identityText}>
                    <Text style={styles.memberName} numberOfLines={2}>
                      {fullName}
                    </Text>
                    <View style={styles.idPill}>
                      <Text style={styles.idPillLabel}>ID</Text>
                      <Text style={styles.idPillValue}>{user.userId}</Text>
                    </View>
                    {user.mlmLevel ? (
                      <Text style={styles.levelText} numberOfLines={1}>
                        {user.mlmLevel}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.metaGrid}>
                  <View style={styles.metaCell}>
                    <Text style={styles.metaLabel}>Location</Text>
                    <Text style={styles.metaValue} numberOfLines={2}>
                      {location}
                    </Text>
                  </View>
                  <View style={styles.metaCell}>
                    <Text style={styles.metaLabel}>Member Since</Text>
                    <Text style={styles.metaValue}>
                      {formatJoinDate(user.createdAt)}
                    </Text>
                  </View>
                  <View style={styles.metaCellFull}>
                    <Text style={styles.metaLabel}>Sponsor</Text>
                    <Text style={styles.metaValue} numberOfLines={1}>
                      {user.sponsorName
                        ? `${user.sponsorName} (${user.sponsorId})`
                        : user.sponsorId || '—'}
                    </Text>
                  </View>
                </View>

                <View style={styles.qrSection}>
                  <View style={styles.qrFrame}>
                    <QRCode
                      value={qrValue}
                      size={140}
                      color={colors.slate[900]}
                      backgroundColor={colors.white}
                    />
                  </View>
                  <Text style={styles.qrTitle}>Scan to verify member</Text>
                  <Text style={styles.qrCaption}>
                    This QR encodes your public referral link only — no private
                    contact or bank details are exposed.
                  </Text>
                </View>
              </View>

              <View style={styles.cardFooter}>
                <ShieldCheck
                  size={15}
                  color={colors.brand.solid}
                  strokeWidth={2}
                />
                <Text style={styles.cardFooterText}>
                  Digital identity issued by YesITryMe
                </Text>
              </View>
            </View>

            <View style={styles.actions}>
              <Button
                title={copied ? 'Member ID Copied' : 'Copy Member ID'}
                variant={copied ? 'secondary' : 'outline'}
                fullWidth
                leftIcon={
                  copied ? (
                    <Check
                      size={18}
                      color={colors.success.solid}
                      strokeWidth={2.4}
                    />
                  ) : (
                    <Copy size={18} color={colors.brand.solid} strokeWidth={2} />
                  )
                }
                onPress={() => {
                  void handleCopyId();
                }}
              />
              <Button
                title="Share ID Details"
                variant="primary"
                fullWidth
                leftIcon={
                  <Share2 size={18} color={colors.white} strokeWidth={2} />
                }
                onPress={() => {
                  void handleShare();
                }}
              />
            </View>

            <Card variant="inset" style={styles.tipCard}>
              <Text style={styles.tipTitle}>Keep your ID current</Text>
              <Text style={styles.tipText}>
                Add a clear profile photo in Profile & Photo and complete KYC
                verification so your Digital ID Card stays up to date.
              </Text>
            </Card>
          </>
        )}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  idCardShell: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.slate[200],
    overflow: 'hidden',
    ...shadows.floating,
  },
  heroNoShadow: {
    shadowOpacity: 0,
    elevation: 0,
  },
  cardHeader: {
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  logoFrame: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    gap: 1,
  },
  brandName: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    color: colors.white,
  },
  cardTag: {
    fontFamily: fonts.semiBold,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 1,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  cardBody: {
    padding: spacing.xl,
    gap: spacing.lg,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  photoFrame: {
    width: 84,
    height: 84,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.brand.softBorder,
    overflow: 'hidden',
    backgroundColor: colors.brand.softBg,
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  photoFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoInitials: {
    fontFamily: fonts.bold,
    fontSize: 28,
    color: colors.brand.solid,
  },
  identityText: {
    flex: 1,
    gap: spacing.xs,
  },
  memberName: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 25,
    color: colors.text.primary,
  },
  idPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.slate[100],
    borderWidth: 1,
    borderColor: colors.slate[200],
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    gap: spacing.xs,
  },
  idPillLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.text.muted,
  },
  idPillValue: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  levelText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brand.solid,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    backgroundColor: colors.slate[50],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.slate[200],
    padding: spacing.md,
  },
  metaCell: {
    width: '46%',
    gap: 2,
  },
  metaCellFull: {
    width: '100%',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.slate[200],
    paddingTop: spacing.sm,
    gap: 2,
  },
  metaLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: colors.text.muted,
  },
  metaValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text.primary,
  },
  qrSection: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingTop: spacing.xs,
  },
  qrFrame: {
    padding: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.slate[200],
    ...shadows.subtle,
    marginBottom: spacing.xs,
  },
  qrTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
  },
  qrCaption: {
    ...typography.caption,
    textAlign: 'center',
    maxWidth: 260,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.brand.softBg,
    borderTopWidth: 1,
    borderTopColor: colors.brand.softBorder,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.lg,
  },
  cardFooterText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.brand.softText,
  },
  actions: {
    gap: spacing.sm,
  },
  tipCard: {
    gap: spacing.xs,
  },
  tipTitle: {
    ...typography.subheading,
    fontSize: 15,
  },
  tipText: {
    ...typography.body,
    fontSize: 14,
    color: colors.text.secondary,
  },
});
