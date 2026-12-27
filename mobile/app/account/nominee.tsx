import React, { useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Edit3,
  Lock,
  MapPin,
  Phone,
  Shield,
  Trash2,
  User,
  UserCheck,
} from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Screen,
  SectionHeader,
} from '@/components/ui';
import {
  BLOOD_RELATIONS,
  deleteNominee,
  getNominee,
  saveNominee,
  type BloodRelation,
} from '@/services/accountApi';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  spacing,
  touchTarget,
  typography,
} from '@/theme/tokens';
import { notifyError, notifySuccess, tapLight } from '@/utils/haptics';

interface NomineeFormErrors {
  name?: string;
  bloodRelation?: string;
  mobile?: string;
  address?: string;
  agreement?: string;
}

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function NomineeScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const queryClient = useQueryClient();

  const nomineeQuery = useQuery({
    queryKey: queryKeys.nominee.byUser(user?.userId ?? ''),
    queryFn: () => getNominee(user?.userId ?? ''),
    enabled: Boolean(isAuthenticated && user?.userId),
    staleTime: 30_000,
  });

  const nominee = nomineeQuery.data ?? null;

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [bloodRelation, setBloodRelation] = useState<BloodRelation | ''>('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [errors, setErrors] = useState<NomineeFormErrors>({});
  const [relationSheetOpen, setRelationSheetOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const savingRef = useRef(false);

  const openEditor = (): void => {
    void tapLight();
    setName(nominee?.name ?? '');
    setBloodRelation(nominee?.bloodRelation ?? '');
    setMobile(nominee?.mobile ?? '');
    setAddress(nominee?.address ?? '');
    setAgreementAccepted(false);
    setErrors({});
    setFeedbackError(null);
    setFeedbackSuccess(null);
    setEditing(true);
  };

  const cancelEditor = (): void => {
    setEditing(false);
    setErrors({});
    setFeedbackError(null);
  };

  const validate = (): NomineeFormErrors => {
    const next: NomineeFormErrors = {};
    const trimmedName = name.trim();
    const trimmedMobile = mobile.trim();
    const trimmedAddress = address.trim();

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      next.name = 'Name must be between 2 and 100 characters.';
    }
    if (
      !bloodRelation ||
      !(BLOOD_RELATIONS as readonly string[]).includes(bloodRelation)
    ) {
      next.bloodRelation = 'Please select a valid blood relation.';
    }
    if (!/^\d{10}$/.test(trimmedMobile)) {
      next.mobile = 'Mobile number must be exactly 10 digits.';
    }
    if (trimmedAddress.length < 10 || trimmedAddress.length > 500) {
      next.address = 'Address must be between 10 and 500 characters.';
    }
    if (!agreementAccepted) {
      next.agreement = 'Please accept the Nominee Agreement to proceed.';
    }
    return next;
  };

  const handleSave = async (): Promise<void> => {
    if (!user?.userId || savingRef.current || saving) {
      return;
    }

    setFeedbackError(null);
    setFeedbackSuccess(null);

    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0 || !bloodRelation) {
      void notifyError();
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      await saveNominee(user.userId, {
        name: name.trim(),
        bloodRelation,
        mobile: mobile.trim(),
        address: address.trim(),
      });
      void notifySuccess();
      setEditing(false);
      setAgreementAccepted(false);
      setFeedbackSuccess('Nominee details saved successfully.');
      await queryClient.invalidateQueries({
        queryKey: queryKeys.nominee.byUser(user.userId),
      });
    } catch (error) {
      void notifyError();
      const info = extractApiError(
        error,
        'Unable to save nominee details. Please try again.',
      );
      setFeedbackError(info.message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDeletePress = (): void => {
    if (!user?.userId || deleting) return;
    void tapLight();
    Alert.alert(
      'Remove Nominee',
      'Are you sure you want to remove your saved nominee information?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            setDeleting(true);
            setFeedbackError(null);
            setFeedbackSuccess(null);
            void deleteNominee(user.userId)
              .then(async () => {
                void notifySuccess();
                setFeedbackSuccess('Nominee details removed.');
                await queryClient.invalidateQueries({
                  queryKey: queryKeys.nominee.byUser(user.userId),
                });
              })
              .catch((error: unknown) => {
                void notifyError();
                setFeedbackError(
                  extractApiError(error, 'Failed to remove nominee.').message,
                );
              })
              .finally(() => {
                setDeleting(false);
              });
          },
        },
      ],
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Nominee Details',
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
        keyboardAvoiding
        edges={['bottom']}
        offline={isOffline}
        refreshing={nomineeQuery.isRefetching}
        onRefresh={() => {
          if (isAuthenticated && user?.userId) {
            void nomineeQuery.refetch();
          }
        }}
        contentContainerStyle={styles.container}
      >
        {!isAuthenticated || !user ? (
          <AuthGateCard
            title="Sign in to manage nominee"
            description="Designate a blood-relation nominee for your YesITryMe account after signing in."
          />
        ) : nomineeQuery.isLoading ? (
          <LoadingState message="Loading nominee details..." />
        ) : nomineeQuery.isError ? (
          <ErrorState
            title="Couldn't load nominee details"
            message={extractApiError(nomineeQuery.error).message}
            onRetry={() => {
              void nomineeQuery.refetch();
            }}
          />
        ) : (
          <>
            {feedbackSuccess ? (
              <View style={styles.successBanner} accessibilityRole="alert">
                <CheckCircle2
                  size={18}
                  color={colors.success.text}
                  strokeWidth={2}
                />
                <Text style={styles.successText}>{feedbackSuccess}</Text>
              </View>
            ) : null}

            {feedbackError ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <AlertCircle
                  size={18}
                  color={colors.danger.text}
                  strokeWidth={2}
                />
                <Text style={styles.errorBannerText}>{feedbackError}</Text>
              </View>
            ) : null}

            {editing ? (
              <>
                <View style={styles.section}>
                  <SectionHeader
                    eyebrow="Nominee Form"
                    title={nominee ? 'Update Nominee' : 'Add Nominee'}
                    subtitle="Select a blood relation and enter accurate contact details."
                  />
                  <Card style={styles.formCard}>
                    <Input
                      label="Nominee Full Name"
                      required
                      value={name}
                      onChangeText={(text) => {
                        setName(text);
                        if (errors.name) {
                          setErrors((prev) => ({ ...prev, name: undefined }));
                        }
                      }}
                      placeholder="Enter full name (2–100 characters)"
                      autoCapitalize="words"
                      maxLength={100}
                      editable={!saving}
                      error={errors.name}
                      leftIcon={
                        <User
                          size={18}
                          color={colors.slate[500]}
                          strokeWidth={2}
                        />
                      }
                    />

                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>
                        Blood Relation <Text style={styles.required}>*</Text>
                      </Text>
                      <Pressable
                        onPress={() => {
                          void tapLight();
                          setRelationSheetOpen(true);
                        }}
                        disabled={saving}
                        accessibilityRole="button"
                        accessibilityLabel="Select blood relation"
                        style={({ pressed }) => [
                          styles.pickerField,
                          errors.bloodRelation ? styles.pickerFieldError : null,
                          pressed && styles.pickerFieldPressed,
                        ]}
                      >
                        <UserCheck
                          size={18}
                          color={colors.slate[500]}
                          strokeWidth={2}
                        />
                        <Text
                          style={[
                            styles.pickerValue,
                            !bloodRelation && styles.pickerPlaceholder,
                          ]}
                        >
                          {bloodRelation || 'Select blood relation'}
                        </Text>
                        <ChevronDown
                          size={18}
                          color={colors.slate[500]}
                          strokeWidth={2}
                        />
                      </Pressable>
                      {errors.bloodRelation ? (
                        <Text style={styles.fieldError}>
                          {errors.bloodRelation}
                        </Text>
                      ) : null}
                    </View>

                    <Input
                      label="Mobile Number"
                      required
                      value={mobile}
                      onChangeText={(text) => {
                        const digits = text.replace(/\D/g, '').slice(0, 10);
                        setMobile(digits);
                        if (errors.mobile) {
                          setErrors((prev) => ({ ...prev, mobile: undefined }));
                        }
                      }}
                      placeholder="10-digit mobile number"
                      keyboardType="phone-pad"
                      maxLength={10}
                      editable={!saving}
                      error={errors.mobile}
                      leftIcon={
                        <Phone
                          size={18}
                          color={colors.slate[500]}
                          strokeWidth={2}
                        />
                      }
                    />

                    <Input
                      label="Complete Address"
                      required
                      value={address}
                      onChangeText={(text) => {
                        setAddress(text);
                        if (errors.address) {
                          setErrors((prev) => ({
                            ...prev,
                            address: undefined,
                          }));
                        }
                      }}
                      placeholder="House/street, city, state, PIN (10–500 chars)"
                      multiline
                      numberOfLines={4}
                      maxLength={500}
                      textAlignVertical="top"
                      editable={!saving}
                      error={errors.address}
                      helperText={`${address.trim().length}/500 characters`}
                      style={styles.multilineInput}
                    />
                  </Card>
                </View>

                <Card variant="accent" style={styles.agreementCard}>
                  <View style={styles.agreementHeader}>
                    <View style={styles.agreementIcon}>
                      <Shield
                        size={18}
                        color={colors.brand.solid}
                        strokeWidth={2}
                      />
                    </View>
                    <Text style={styles.agreementTitle}>Nominee Agreement</Text>
                  </View>

                  <Text style={styles.agreementBody}>
                    I,{' '}
                    <Text style={styles.boldText}>
                      {user.firstName} {user.lastName}
                    </Text>
                    , designate my business nominee from my blood relation and
                    agree to the rules and Terms & Conditions of YesITryMe.
                    Commissions are variable, not a salary, and no income is
                    guaranteed.
                  </Text>

                  <Pressable
                    onPress={() => {
                      void tapLight();
                      setAgreementAccepted((prev) => !prev);
                      if (errors.agreement) {
                        setErrors((prev) => ({
                          ...prev,
                          agreement: undefined,
                        }));
                      }
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: agreementAccepted }}
                    style={styles.checkboxRow}
                  >
                    <View
                      style={[
                        styles.checkboxBox,
                        agreementAccepted && styles.checkboxBoxChecked,
                      ]}
                    >
                      {agreementAccepted ? (
                        <Check
                          size={14}
                          color={colors.white}
                          strokeWidth={3}
                        />
                      ) : null}
                    </View>
                    <Text style={styles.checkboxLabel}>
                      I have read and agree to the nominee terms and authorize
                      secure storage of this information for account security.
                    </Text>
                  </Pressable>

                  {errors.agreement ? (
                    <Text style={styles.fieldError}>{errors.agreement}</Text>
                  ) : null}

                  <View style={styles.encryptRow}>
                    <Lock
                      size={13}
                      color={colors.brand.softText}
                      strokeWidth={2}
                    />
                    <Text style={styles.encryptText}>
                      Stored securely and encrypted in transit.
                    </Text>
                  </View>
                </Card>

                <View style={styles.actionStack}>
                  <Button
                    title={saving ? 'Saving Nominee...' : 'Save Nominee'}
                    variant="primary"
                    fullWidth
                    loading={saving}
                    disabled={saving || !agreementAccepted || isOffline}
                    onPress={() => {
                      void handleSave();
                    }}
                  />
                  <Button
                    title="Cancel"
                    variant="secondary"
                    fullWidth
                    disabled={saving}
                    onPress={cancelEditor}
                  />
                </View>
              </>
            ) : nominee ? (
              <>
                <Card style={styles.summaryCard}>
                  <View style={styles.nomineeHeader}>
                    <View style={styles.nomineeAvatar}>
                      <UserCheck
                        size={26}
                        color={colors.brand.solid}
                        strokeWidth={2}
                      />
                    </View>
                    <View style={styles.nomineeIdentity}>
                      <Text style={styles.nomineeName}>{nominee.name}</Text>
                      <Badge label={nominee.bloodRelation} tone="accent" />
                    </View>
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.infoList}>
                    <View style={styles.infoRow}>
                      <Phone
                        size={17}
                        color={colors.slate[500]}
                        strokeWidth={2}
                      />
                      <View style={styles.infoCopy}>
                        <Text style={styles.infoLabel}>Mobile Number</Text>
                        <Text style={styles.infoValue}>
                          +91 {nominee.mobile}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.infoRow}>
                      <MapPin
                        size={17}
                        color={colors.slate[500]}
                        strokeWidth={2}
                      />
                      <View style={styles.infoCopy}>
                        <Text style={styles.infoLabel}>Address</Text>
                        <Text style={styles.infoValue}>{nominee.address}</Text>
                      </View>
                    </View>

                    <View style={styles.infoRow}>
                      <Calendar
                        size={17}
                        color={colors.slate[500]}
                        strokeWidth={2}
                      />
                      <View style={styles.infoCopy}>
                        <Text style={styles.infoLabel}>Added Date</Text>
                        <Text style={styles.infoValue}>
                          {formatDate(nominee.addedDate || nominee.createdAt)}
                        </Text>
                      </View>
                    </View>
                  </View>
                </Card>

                <View style={styles.actionStack}>
                  <Button
                    title="Edit Nominee Details"
                    variant="primary"
                    fullWidth
                    leftIcon={
                      <Edit3 size={17} color={colors.white} strokeWidth={2} />
                    }
                    onPress={openEditor}
                  />
                  <Button
                    title={deleting ? 'Removing...' : 'Remove Nominee'}
                    variant="outline"
                    fullWidth
                    loading={deleting}
                    disabled={deleting || isOffline}
                    leftIcon={
                      <Trash2
                        size={17}
                        color={colors.danger.solid}
                        strokeWidth={2}
                      />
                    }
                    style={styles.deleteButton}
                    onPress={handleDeletePress}
                  />
                </View>
              </>
            ) : (
              <EmptyState
                icon={
                  <UserCheck
                    size={28}
                    color={colors.brand.solid}
                    strokeWidth={1.8}
                  />
                }
                title="No nominee added yet"
                description="Designate a trusted blood-relation nominee to help protect your YesITryMe account."
                actionLabel="Add Nominee"
                onAction={openEditor}
              />
            )}
          </>
        )}
      </Screen>

      <BottomSheet
        visible={relationSheetOpen}
        onClose={() => setRelationSheetOpen(false)}
        title="Select Blood Relation"
        subtitle="Only eligible blood relations are accepted"
        maxHeight="70%"
      >
        <View style={styles.relationList}>
          {BLOOD_RELATIONS.map((relation, idx) => {
            const selected = relation === bloodRelation;
            return (
              <Pressable
                key={relation}
                onPress={() => {
                  void tapLight();
                  setBloodRelation(relation);
                  setErrors((prev) => ({ ...prev, bloodRelation: undefined }));
                  setRelationSheetOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.relationRow,
                  idx < BLOOD_RELATIONS.length - 1 && styles.relationRowDivider,
                  selected && styles.relationRowSelected,
                  pressed && styles.relationRowPressed,
                ]}
              >
                <Text
                  style={[
                    styles.relationText,
                    selected && styles.relationTextSelected,
                  ]}
                >
                  {relation}
                </Text>
                {selected ? (
                  <Check
                    size={18}
                    color={colors.brand.solid}
                    strokeWidth={2.5}
                  />
                ) : null}
              </Pressable>
            );
          })}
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
    flexGrow: 1,
  },
  section: {
    gap: spacing.sm,
  },
  formCard: {
    gap: spacing.lg,
  },
  fieldGroup: {
    width: '100%',
  },
  fieldLabel: {
    ...typography.label,
    color: colors.slate[700],
    marginBottom: spacing.xs + 2,
  },
  required: {
    color: colors.danger.solid,
  },
  pickerField: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  pickerFieldError: {
    borderColor: colors.danger.solid,
  },
  pickerFieldPressed: {
    backgroundColor: colors.slate[50],
  },
  pickerValue: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text.primary,
  },
  pickerPlaceholder: {
    color: colors.slate[400],
  },
  fieldError: {
    ...typography.caption,
    color: colors.danger.solid,
    marginTop: spacing.xs,
  },
  multilineInput: {
    minHeight: 96,
    paddingTop: spacing.sm + 2,
  },
  agreementCard: {
    gap: spacing.md,
  },
  agreementHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  agreementIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agreementTitle: {
    ...typography.subheading,
    color: colors.brand.softText,
  },
  agreementBody: {
    ...typography.body,
    fontSize: 13,
    lineHeight: 20,
    color: colors.slate[700],
  },
  boldText: {
    fontFamily: fonts.semiBold,
    color: colors.text.primary,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + 2,
    minHeight: touchTarget,
    paddingVertical: spacing.xs,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: radius.xs,
    borderWidth: 1.8,
    borderColor: colors.brand.solid,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxBoxChecked: {
    backgroundColor: colors.brand.solid,
    borderColor: colors.brand.solid,
  },
  checkboxLabel: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.text.primary,
  },
  encryptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  encryptText: {
    ...typography.caption,
    color: colors.brand.softText,
  },
  actionStack: {
    gap: spacing.sm,
  },
  summaryCard: {
    gap: spacing.lg,
  },
  nomineeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  nomineeAvatar: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nomineeIdentity: {
    flex: 1,
    gap: spacing.xs,
  },
  nomineeName: {
    ...typography.heading,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.slate[200],
  },
  infoList: {
    gap: spacing.md,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  infoCopy: {
    flex: 1,
    gap: 2,
  },
  infoLabel: {
    ...typography.caption,
  },
  infoValue: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text.primary,
  },
  deleteButton: {
    borderColor: colors.danger.border,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.success.bg,
    borderWidth: 1,
    borderColor: colors.success.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  successText: {
    ...typography.label,
    color: colors.success.text,
    flex: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.danger.bg,
    borderWidth: 1,
    borderColor: colors.danger.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorBannerText: {
    ...typography.label,
    color: colors.danger.text,
    flex: 1,
  },
  relationList: {
    marginHorizontal: -spacing.xl,
  },
  relationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: touchTarget,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm + 2,
  },
  relationRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.slate[200],
  },
  relationRowSelected: {
    backgroundColor: colors.brand.softBg,
  },
  relationRowPressed: {
    backgroundColor: colors.slate[50],
  },
  relationText: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.text.primary,
  },
  relationTextSelected: {
    fontFamily: fonts.semiBold,
    color: colors.brand.solid,
  },
});
