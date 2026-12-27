import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { Stack, router, type Href } from 'expo-router';
import {
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Info,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  ListRow,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { uploadProfilePhoto } from '@/services/accountApi';
import { extractApiError } from '@/services/apiClient';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  spacing,
  statusTone,
  touchTarget,
  typography,
} from '@/theme/tokens';
import { notifyError, notifySuccess, tapLight } from '@/utils/haptics';
import { pickAndCompressImage } from '@/utils/imageUpload';

function getInitials(firstName?: string, lastName?: string, userId?: string): string {
  const combined = `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase();
  return combined || (userId?.slice(0, 2) || 'YM').toUpperCase();
}

function formatDate(value?: string | null): string {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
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

interface DetailRowProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  divider?: boolean;
  rightElement?: React.ReactNode;
}

function DetailRow({
  icon,
  label,
  value,
  divider = true,
  rightElement,
}: DetailRowProps): React.ReactElement {
  return (
    <View style={[styles.detailRow, divider && styles.detailRowDivider]}>
      <View style={styles.detailIconWrap}>{icon}</View>
      <View style={styles.detailText}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value || '—'}</Text>
      </View>
      {rightElement}
    </View>
  );
}

export default function ProfileScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const setUser = useAuthStore((state) => state.setUser);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const handleCopyId = async (): Promise<void> => {
    if (!user?.userId) return;
    await Clipboard.setStringAsync(user.userId);
    void notifySuccess();
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handlePickPhoto = async (source: 'camera' | 'library'): Promise<void> => {
    if (!user || uploading) return;
    setPhotoSheetOpen(false);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const compressed = await pickAndCompressImage({
        source,
        maxWidth: 600,
        quality: 0.78,
        allowsEditing: true,
        aspect: [1, 1],
      });
      if (!compressed) {
        return;
      }

      setUploading(true);
      const result = await uploadProfilePhoto(compressed);
      if (!result.success || !result.imageUrl) {
        throw new Error(result.message || 'Unable to update profile photo.');
      }

      await setUser({
        ...user,
        imageUrl: result.imageUrl,
      });
      void notifySuccess();
      setSuccessMsg('Profile photo updated successfully.');
    } catch (error) {
      void notifyError();
      const info = extractApiError(error, 'Failed to upload profile photo.');
      setErrorMsg(info.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Profile & Photo',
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
            title="Sign in to view your profile"
            description="Access your member details and update your profile photo once signed in."
          />
        ) : (
          <>
            <Card style={styles.avatarCard}>
              <View style={styles.avatarWrap}>
                {user.imageUrl ? (
                  <Image
                    source={{ uri: user.imageUrl }}
                    style={styles.avatarImage}
                    contentFit="cover"
                    transition={200}
                  />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitials}>
                      {getInitials(user.firstName, user.lastName, user.userId)}
                    </Text>
                  </View>
                )}

                {uploading ? (
                  <View style={styles.avatarOverlay}>
                    <ActivityIndicator size="small" color={colors.white} />
                  </View>
                ) : null}

                <Pressable
                  onPress={() => {
                    void tapLight();
                    setPhotoSheetOpen(true);
                  }}
                  disabled={uploading}
                  accessibilityRole="button"
                  accessibilityLabel="Change profile photo"
                  style={({ pressed }) => [
                    styles.cameraFab,
                    pressed && styles.cameraFabPressed,
                  ]}
                >
                  <Camera size={18} color={colors.white} strokeWidth={2.2} />
                </Pressable>
              </View>

              <Text style={styles.name}>
                {`${user.firstName} ${user.lastName}`.trim() || user.userId}
              </Text>
              <Text style={styles.userIdText}>Member ID: {user.userId}</Text>

              <View style={styles.badgeRow}>
                <Badge
                  label={formatStatus(user.status)}
                  tone={statusTone(user.status)}
                />
                {user.mlmLevel ? (
                  <Badge label={user.mlmLevel} tone="accent" />
                ) : null}
              </View>

              <Button
                title={uploading ? 'Uploading Photo...' : 'Change Profile Photo'}
                variant="outline"
                size="sm"
                loading={uploading}
                disabled={uploading || isOffline}
                leftIcon={
                  <Camera size={16} color={colors.brand.solid} strokeWidth={2} />
                }
                onPress={() => setPhotoSheetOpen(true)}
                style={styles.photoButton}
              />
              <Text style={styles.photoHint}>
                Photos are resized to 600px JPEG for quick upload.
              </Text>
            </Card>

            {successMsg ? (
              <View style={styles.feedbackSuccess} accessibilityRole="alert">
                <CheckCircle2
                  size={18}
                  color={colors.success.text}
                  strokeWidth={2}
                />
                <Text style={styles.feedbackSuccessText}>{successMsg}</Text>
              </View>
            ) : null}

            {errorMsg ? (
              <View style={styles.feedbackError} accessibilityRole="alert">
                <Info size={18} color={colors.danger.text} strokeWidth={2} />
                <Text style={styles.feedbackErrorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <View style={styles.section}>
              <SectionHeader eyebrow="Identity" title="Personal Details" />
              <Card padded={false} style={styles.detailsCard}>
                <DetailRow
                  icon={<User size={18} color={colors.slate[600]} strokeWidth={2} />}
                  label="Full Name"
                  value={`${user.firstName} ${user.lastName}`.trim()}
                />
                <DetailRow
                  icon={
                    <ShieldCheck
                      size={18}
                      color={colors.brand.solid}
                      strokeWidth={2}
                    />
                  }
                  label="Member ID"
                  value={user.userId}
                  rightElement={
                    <Pressable
                      onPress={() => {
                        void handleCopyId();
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Copy Member ID"
                      style={({ pressed }) => [
                        styles.copyIconBtn,
                        pressed && styles.copyIconBtnPressed,
                      ]}
                    >
                      {copiedId ? (
                        <Check
                          size={18}
                          color={colors.success.solid}
                          strokeWidth={2.4}
                        />
                      ) : (
                        <Copy
                          size={17}
                          color={colors.slate[600]}
                          strokeWidth={2}
                        />
                      )}
                    </Pressable>
                  }
                />
                <DetailRow
                  icon={<Phone size={18} color={colors.slate[600]} strokeWidth={2} />}
                  label="Mobile Number"
                  value={user.mobile ? `+91 ${user.mobile}` : '—'}
                />
                <DetailRow
                  icon={<Mail size={18} color={colors.slate[600]} strokeWidth={2} />}
                  label="Email Address"
                  value={user.email}
                />
                <DetailRow
                  icon={
                    <MapPin size={18} color={colors.slate[600]} strokeWidth={2} />
                  }
                  label="Location"
                  value={[user.city, user.state].filter(Boolean).join(', ')}
                />
                <DetailRow
                  icon={
                    <MapPin size={18} color={colors.slate[600]} strokeWidth={2} />
                  }
                  label="Address"
                  value={user.address}
                  divider={false}
                />
              </Card>
            </View>

            <View style={styles.section}>
              <SectionHeader eyebrow="Membership" title="Account Summary" />
              <Card padded={false} style={styles.detailsCard}>
                <DetailRow
                  icon={<Users size={18} color={colors.slate[600]} strokeWidth={2} />}
                  label="Sponsor"
                  value={
                    user.sponsorName
                      ? `${user.sponsorName} (${user.sponsorId})`
                      : user.sponsorId
                  }
                />
                <DetailRow
                  icon={
                    <Calendar size={18} color={colors.slate[600]} strokeWidth={2} />
                  }
                  label="Joined On"
                  value={formatDate(user.createdAt)}
                />
                <DetailRow
                  icon={
                    <Calendar size={18} color={colors.slate[600]} strokeWidth={2} />
                  }
                  label="Activation Date"
                  value={formatDate(user.activationDate)}
                />
                <DetailRow
                  icon={
                    <ShieldCheck
                      size={18}
                      color={colors.slate[600]}
                      strokeWidth={2}
                    />
                  }
                  label="KYC Approved Date"
                  value={formatDate(user.kycApprovedDate)}
                  divider={false}
                />
              </Card>
            </View>

            <Card variant="inset" style={styles.noticeCard}>
              <View style={styles.noticeHeader}>
                <Info size={18} color={colors.info.solid} strokeWidth={2} />
                <Text style={styles.noticeTitle}>Need to update details?</Text>
              </View>
              <Text style={styles.noticeBody}>
                You can update your profile photo right here. To change your
                name, mobile number, email, or address, please contact our
                support team for verification.
              </Text>
              <Button
                title="Contact Support"
                variant="secondary"
                size="sm"
                leftIcon={
                  <Mail size={16} color={colors.slate[800]} strokeWidth={2} />
                }
                onPress={() => router.push('/info/contact' as Href)}
              />
            </Card>
          </>
        )}
      </Screen>

      <BottomSheet
        visible={photoSheetOpen}
        onClose={() => setPhotoSheetOpen(false)}
        title="Update Profile Photo"
        subtitle="Choose a clear front-facing photo (JPG/PNG)"
      >
        <View style={styles.sheetOptions}>
          <ListRow
            title="Take Photo"
            subtitle="Use your device camera"
            icon={<Camera size={19} color={colors.brand.solid} strokeWidth={2} />}
            iconBg={colors.brand.softBg}
            iconBorder={colors.brand.softBorder}
            onPress={() => {
              void handlePickPhoto('camera');
            }}
            divider
          />
          <ListRow
            title="Choose from Gallery"
            subtitle="Pick an existing photo"
            icon={<ImageIcon size={19} color={colors.info.solid} strokeWidth={2} />}
            iconBg={colors.info.bg}
            iconBorder={colors.info.border}
            onPress={() => {
              void handlePickPhoto('library');
            }}
          />
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  avatarCard: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.xl,
    gap: spacing.xs,
  },
  avatarWrap: {
    width: 108,
    height: 108,
    borderRadius: radius.full,
    position: 'relative',
    marginBottom: spacing.sm,
  },
  avatarImage: {
    width: 108,
    height: 108,
    borderRadius: radius.full,
    borderWidth: 3,
    borderColor: colors.brand.softBorder,
    backgroundColor: colors.slate[100],
  },
  avatarFallback: {
    width: 108,
    height: 108,
    borderRadius: radius.full,
    borderWidth: 3,
    borderColor: colors.brand.softBorder,
    backgroundColor: colors.brand.softBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontFamily: fonts.bold,
    fontSize: 34,
    color: colors.brand.solid,
  },
  avatarOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.full,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraFab: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.brand.solid,
    borderWidth: 3,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraFabPressed: {
    backgroundColor: colors.brand.solidPressed,
  },
  name: {
    ...typography.title,
    textAlign: 'center',
  },
  userIdText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text.muted,
    fontVariant: ['tabular-nums'],
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  photoButton: {
    marginTop: spacing.md,
  },
  photoHint: {
    ...typography.caption,
    marginTop: spacing.xxs,
    textAlign: 'center',
  },
  feedbackSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.success.bg,
    borderWidth: 1,
    borderColor: colors.success.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  feedbackSuccessText: {
    ...typography.label,
    color: colors.success.text,
    flex: 1,
  },
  feedbackError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.danger.bg,
    borderWidth: 1,
    borderColor: colors.danger.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  feedbackErrorText: {
    ...typography.label,
    color: colors.danger.text,
    flex: 1,
  },
  section: {
    gap: spacing.sm,
  },
  detailsCard: {
    overflow: 'hidden',
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  detailRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.slate[200],
  },
  detailIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.slate[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailText: {
    flex: 1,
    gap: 2,
  },
  detailLabel: {
    ...typography.caption,
    color: colors.text.muted,
  },
  detailValue: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text.primary,
  },
  copyIconBtn: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyIconBtnPressed: {
    backgroundColor: colors.slate[100],
  },
  noticeCard: {
    gap: spacing.sm,
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  noticeTitle: {
    ...typography.subheading,
    fontSize: 15,
  },
  noticeBody: {
    ...typography.body,
    fontSize: 14,
    color: colors.text.secondary,
  },
  sheetOptions: {
    marginHorizontal: -spacing.xl,
  },
});
