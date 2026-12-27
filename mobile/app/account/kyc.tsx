import React, { useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import {
  AlertCircle,
  Banknote,
  Camera,
  CheckCircle2,
  Clock,
  FileCheck2,
  Image as ImageIcon,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react-native';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  ErrorState,
  Input,
  ListRow,
  LoadingState,
  Screen,
  SectionHeader,
} from '@/components/ui';
import {
  getKycStatus,
  maskAccountNumber,
  submitKyc,
  type KycRecord,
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
  typography,
} from '@/theme/tokens';
import { notifyError, notifySuccess, tapLight } from '@/utils/haptics';
import {
  pickAndCompressImage,
  type CompressedImage,
} from '@/utils/imageUpload';

type DocFieldKey = 'aadhaar' | 'pan' | 'kycDoc';

interface DocFieldMeta {
  key: DocFieldKey;
  title: string;
  description: string;
}

const DOC_FIELDS: readonly DocFieldMeta[] = [
  {
    key: 'aadhaar',
    title: 'Aadhaar Card Image',
    description: 'Clear photo of your Aadhaar card (JPG/PNG only)',
  },
  {
    key: 'pan',
    title: 'PAN Card Image',
    description: 'Clear photo of your PAN card (JPG/PNG only)',
  },
  {
    key: 'kycDoc',
    title: 'Bank Proof / KYC Document',
    description: 'Passbook front page or cancelled cheque image (JPG/PNG only)',
  },
];

const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

interface FormErrors {
  name?: string;
  accountNo?: string;
  confirmAccountNo?: string;
  ifsc?: string;
  branch?: string;
  aadhaar?: string;
  pan?: string;
  kycDoc?: string;
}

interface SummaryRowProps {
  label: string;
  value: string;
  divider?: boolean;
}

function SummaryRow({
  label,
  value,
  divider = true,
}: SummaryRowProps): React.ReactElement {
  return (
    <View style={[styles.summaryRow, divider && styles.summaryRowDivider]}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value || '—'}</Text>
    </View>
  );
}

interface DocPickerCardProps {
  meta: DocFieldMeta;
  file: CompressedImage | null;
  error?: string;
  disabled?: boolean;
  onSelect: () => void;
  onRemove: () => void;
}

function DocPickerCard({
  meta,
  file,
  error,
  disabled,
  onSelect,
  onRemove,
}: DocPickerCardProps): React.ReactElement {
  return (
    <View style={styles.docBlock}>
      <Text style={styles.docTitle}>
        {meta.title} <Text style={styles.required}>*</Text>
      </Text>
      <Text style={styles.docDesc}>{meta.description}</Text>

      {file ? (
        <View style={styles.docPreviewCard}>
          <Image
            source={{ uri: file.uri }}
            style={styles.docThumb}
            contentFit="cover"
          />
          <View style={styles.docPreviewInfo}>
            <View style={styles.docReadyRow}>
              <FileCheck2
                size={15}
                color={colors.success.solid}
                strokeWidth={2}
              />
              <Text style={styles.docReadyText}>Ready to upload</Text>
            </View>
            <Text style={styles.docMetaText} numberOfLines={1}>
              JPEG • {file.width}×{file.height}px
            </Text>
            <View style={styles.docActionRow}>
              <Pressable
                onPress={onSelect}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={`Replace ${meta.title}`}
                style={styles.docMiniBtn}
              >
                <RefreshCw
                  size={13}
                  color={colors.brand.solid}
                  strokeWidth={2}
                />
                <Text style={styles.docMiniBtnText}>Replace</Text>
              </Pressable>
              <Pressable
                onPress={onRemove}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${meta.title}`}
                style={styles.docMiniBtn}
              >
                <Trash2
                  size={13}
                  color={colors.danger.solid}
                  strokeWidth={2}
                />
                <Text
                  style={[styles.docMiniBtnText, styles.docMiniBtnDanger]}
                >
                  Remove
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : (
        <Pressable
          onPress={onSelect}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Upload ${meta.title}`}
          style={({ pressed }) => [
            styles.docUploadBox,
            error ? styles.docUploadBoxError : null,
            pressed && !disabled && styles.docUploadBoxPressed,
          ]}
        >
          <View style={styles.docUploadIcon}>
            <Upload size={20} color={colors.brand.solid} strokeWidth={2} />
          </View>
          <View style={styles.docUploadCopy}>
            <Text style={styles.docUploadTitle}>Tap to upload image</Text>
            <Text style={styles.docUploadHint}>
              JPG or PNG • Auto-compressed
            </Text>
          </View>
        </Pressable>
      )}

      {error ? (
        <Text style={styles.errorText} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export default function KycScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const queryClient = useQueryClient();

  const kycQuery = useQuery({
    queryKey: queryKeys.kyc.status,
    queryFn: getKycStatus,
    enabled: Boolean(isAuthenticated && user),
    staleTime: 30_000,
  });

  const [isResubmitting, setIsResubmitting] = useState(false);
  const [name, setName] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [confirmAccountNo, setConfirmAccountNo] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [branch, setBranch] = useState('');
  const [docs, setDocs] = useState<Record<DocFieldKey, CompressedImage | null>>({
    aadhaar: null,
    pan: null,
    kycDoc: null,
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const [pickerField, setPickerField] = useState<DocFieldKey | null>(null);

  const kycData: KycRecord | null = kycQuery.data ?? null;
  const showForm =
    !kycQuery.isLoading &&
    !kycQuery.isError &&
    (!kycData || (kycData.status === 'rejected' && isResubmitting));

  const startResubmit = (): void => {
    void tapLight();
    setName(kycData?.name ?? '');
    setAccountNo('');
    setConfirmAccountNo('');
    setIfsc(kycData?.ifsc ?? '');
    setBranch(kycData?.branch ?? '');
    setDocs({ aadhaar: null, pan: null, kycDoc: null });
    setErrors({});
    setSubmitError(null);
    setSubmitSuccess(null);
    setIsResubmitting(true);
  };

  const handlePickDocument = async (
    field: DocFieldKey,
    source: 'camera' | 'library',
  ): Promise<void> => {
    setPickerField(null);
    setSubmitError(null);
    try {
      const image = await pickAndCompressImage({
        source,
        maxWidth: 1280,
        quality: 0.78,
      });
      if (!image) return;
      setDocs((prev) => ({ ...prev, [field]: image }));
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    } catch (error) {
      void notifyError();
      const info = extractApiError(error, 'Could not select image.');
      setSubmitError(info.message);
    }
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    const trimmedName = name.trim();
    const cleanAccount = accountNo.replace(/\s+/g, '');
    const cleanConfirm = confirmAccountNo.replace(/\s+/g, '');
    const cleanIfsc = ifsc.trim().toUpperCase();
    const trimmedBranch = branch.trim();

    if (trimmedName.length < 2) {
      next.name = 'Enter the full account holder name (min 2 characters).';
    }
    if (!/^\d{9,18}$/.test(cleanAccount)) {
      next.accountNo = 'Enter a valid bank account number (9 to 18 digits).';
    }
    if (!cleanConfirm) {
      next.confirmAccountNo = 'Please re-enter your account number.';
    } else if (cleanAccount !== cleanConfirm) {
      next.confirmAccountNo = 'Account numbers do not match.';
    }
    if (!IFSC_REGEX.test(cleanIfsc)) {
      next.ifsc = 'Enter a valid 11-character IFSC code (e.g., SBIN0001234).';
    }
    if (trimmedBranch.length < 2) {
      next.branch = 'Branch name is required.';
    }
    if (!docs.aadhaar) {
      next.aadhaar = 'Aadhaar card image is required.';
    }
    if (!docs.pan) {
      next.pan = 'PAN card image is required.';
    }
    if (!docs.kycDoc) {
      next.kycDoc = 'Bank proof / KYC document image is required.';
    }

    return next;
  };

  const handleSubmit = async (): Promise<void> => {
    if (submittingRef.current || submitting) {
      return;
    }

    setSubmitError(null);
    setSubmitSuccess(null);

    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      void notifyError();
      return;
    }

    if (!docs.aadhaar || !docs.pan || !docs.kycDoc) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const response = await submitKyc({
        name: name.trim(),
        accountNo: accountNo.replace(/\s+/g, ''),
        ifsc: ifsc.trim().toUpperCase(),
        branch: branch.trim(),
        aadhaar: docs.aadhaar,
        pan: docs.pan,
        kycDoc: docs.kycDoc,
      });

      if (!response.success) {
        throw new Error(response.message || 'Failed to submit KYC application.');
      }

      void notifySuccess();
      setIsResubmitting(false);
      setAccountNo('');
      setConfirmAccountNo('');
      setDocs({ aadhaar: null, pan: null, kycDoc: null });
      setSubmitSuccess(
        'KYC submitted successfully. Our verification team will review your documents.',
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.kyc.status });
    } catch (error) {
      void notifyError();
      const info = extractApiError(
        error,
        'Unable to submit KYC. Please check your connection and try again.',
      );
      setSubmitError(info.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const activeDocMeta = DOC_FIELDS.find((d) => d.key === pickerField) ?? null;

  return (
    <>
      <Stack.Screen
        options={{
          title: 'KYC Verification',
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
        refreshing={kycQuery.isRefetching}
        onRefresh={() => {
          if (isAuthenticated && user) {
            void kycQuery.refetch();
          }
        }}
        contentContainerStyle={styles.container}
      >
        {!isAuthenticated || !user ? (
          <AuthGateCard
            title="Sign in for KYC Verification"
            description="Submit your bank and identity documents securely after signing in."
          />
        ) : kycQuery.isLoading ? (
          <LoadingState message="Checking your KYC status..." />
        ) : kycQuery.isError ? (
          <ErrorState
            title="Couldn't load KYC status"
            message={extractApiError(kycQuery.error).message}
            onRetry={() => {
              void kycQuery.refetch();
            }}
          />
        ) : (
          <>
            {submitSuccess ? (
              <View style={styles.successBanner} accessibilityRole="alert">
                <CheckCircle2
                  size={19}
                  color={colors.success.text}
                  strokeWidth={2}
                />
                <Text style={styles.successBannerText}>{submitSuccess}</Text>
              </View>
            ) : null}

            {!kycData ? (
              <Card variant="inset" style={styles.statusBanner}>
                <View style={styles.statusRow}>
                  <View
                    style={[
                      styles.statusIconWrap,
                      {
                        backgroundColor: colors.info.bg,
                        borderColor: colors.info.border,
                      },
                    ]}
                  >
                    <ShieldCheck
                      size={22}
                      color={colors.info.solid}
                      strokeWidth={2}
                    />
                  </View>
                  <View style={styles.statusCopy}>
                    <View style={styles.statusTitleRow}>
                      <Text style={styles.statusTitle}>KYC Status</Text>
                      <Badge label="Not Submitted" tone="neutral" />
                    </View>
                    <Text style={styles.statusSubtitle}>
                      Submit your bank details and clear JPG/PNG photos of your
                      Aadhaar, PAN, and bank proof for verification.
                    </Text>
                  </View>
                </View>
              </Card>
            ) : null}

            {kycData && !isResubmitting ? (
              <>
                <Card
                  style={[
                    styles.statusCard,
                    kycData.status === 'approved' && styles.statusCardApproved,
                    kycData.status === 'pending' && styles.statusCardPending,
                    kycData.status === 'rejected' && styles.statusCardRejected,
                  ]}
                >
                  <View style={styles.statusRow}>
                    <View
                      style={[
                        styles.statusIconWrap,
                        kycData.status === 'approved' && {
                          backgroundColor: colors.success.bg,
                          borderColor: colors.success.border,
                        },
                        kycData.status === 'pending' && {
                          backgroundColor: colors.pending.bg,
                          borderColor: colors.pending.border,
                        },
                        kycData.status === 'rejected' && {
                          backgroundColor: colors.danger.bg,
                          borderColor: colors.danger.border,
                        },
                      ]}
                    >
                      {kycData.status === 'approved' ? (
                        <CheckCircle2
                          size={24}
                          color={colors.success.solid}
                          strokeWidth={2}
                        />
                      ) : kycData.status === 'pending' ? (
                        <Clock
                          size={24}
                          color={colors.pending.solid}
                          strokeWidth={2}
                        />
                      ) : (
                        <AlertCircle
                          size={24}
                          color={colors.danger.solid}
                          strokeWidth={2}
                        />
                      )}
                    </View>

                    <View style={styles.statusCopy}>
                      <View style={styles.statusTitleRow}>
                        <Text style={styles.statusTitle}>
                          {kycData.status === 'approved'
                            ? 'KYC Approved'
                            : kycData.status === 'pending'
                              ? 'Under Review'
                              : 'KYC Rejected'}
                        </Text>
                        <Badge
                          label={
                            kycData.status === 'approved'
                              ? 'Approved'
                              : kycData.status === 'pending'
                                ? 'Pending'
                                : 'Rejected'
                          }
                          tone={
                            kycData.status === 'approved'
                              ? 'success'
                              : kycData.status === 'pending'
                                ? 'pending'
                                : 'danger'
                          }
                        />
                      </View>
                      <Text style={styles.statusSubtitle}>
                        {kycData.status === 'approved'
                          ? 'Your identity and bank details have been verified.'
                          : kycData.status === 'pending'
                            ? 'Your application is being reviewed by our team. No further action is needed.'
                            : 'Please review the remarks below and resubmit with clear images.'}
                      </Text>
                    </View>
                  </View>

                  {kycData.adminNotes?.trim() ? (
                    <View
                      style={[
                        styles.notesBox,
                        kycData.status === 'rejected'
                          ? styles.notesBoxDanger
                          : styles.notesBoxNeutral,
                      ]}
                    >
                      <Text
                        style={[
                          styles.notesLabel,
                          kycData.status === 'rejected' &&
                            styles.notesLabelDanger,
                        ]}
                      >
                        Reviewer Remarks
                      </Text>
                      <Text style={styles.notesText}>{kycData.adminNotes}</Text>
                    </View>
                  ) : null}

                  {kycData.status === 'rejected' ? (
                    <Button
                      title="Resubmit KYC Documents"
                      variant="primary"
                      fullWidth
                      leftIcon={
                        <RefreshCw
                          size={17}
                          color={colors.white}
                          strokeWidth={2}
                        />
                      }
                      onPress={startResubmit}
                    />
                  ) : null}
                </Card>

                <View style={styles.section}>
                  <SectionHeader eyebrow="Submitted" title="Verification Summary" />
                  <Card padded={false} style={styles.summaryCard}>
                    <SummaryRow label="Account Holder" value={kycData.name} />
                    <SummaryRow
                      label="Account Number"
                      value={maskAccountNumber(kycData.accountNo)}
                    />
                    <SummaryRow label="IFSC Code" value={kycData.ifsc} />
                    <SummaryRow label="Branch" value={kycData.branch} />
                    <SummaryRow
                      label="Submitted On"
                      value={formatDateTime(
                        kycData.submittedAt || kycData.createdAt,
                      )}
                    />
                    <SummaryRow
                      label="Reviewed On"
                      value={formatDateTime(kycData.reviewedAt)}
                      divider={false}
                    />
                  </Card>
                </View>

                <View style={styles.section}>
                  <SectionHeader eyebrow="Files" title="Documents Uploaded" />
                  <Card padded={false} style={styles.summaryCard}>
                    <ListRow
                      title="Aadhaar Card"
                      icon={
                        <FileCheck2
                          size={18}
                          color={
                            kycData.aadhaarUrl
                              ? colors.success.solid
                              : colors.slate[400]
                          }
                          strokeWidth={2}
                        />
                      }
                      iconBg={
                        kycData.aadhaarUrl ? colors.success.bg : colors.slate[100]
                      }
                      iconBorder={
                        kycData.aadhaarUrl
                          ? colors.success.border
                          : colors.slate[200]
                      }
                      badge={{
                        label: kycData.aadhaarUrl ? 'Uploaded' : 'Missing',
                        tone: kycData.aadhaarUrl ? 'success' : 'neutral',
                      }}
                      showChevron={false}
                      divider
                    />
                    <ListRow
                      title="PAN Card"
                      icon={
                        <FileCheck2
                          size={18}
                          color={
                            kycData.panUrl
                              ? colors.success.solid
                              : colors.slate[400]
                          }
                          strokeWidth={2}
                        />
                      }
                      iconBg={
                        kycData.panUrl ? colors.success.bg : colors.slate[100]
                      }
                      iconBorder={
                        kycData.panUrl ? colors.success.border : colors.slate[200]
                      }
                      badge={{
                        label: kycData.panUrl ? 'Uploaded' : 'Missing',
                        tone: kycData.panUrl ? 'success' : 'neutral',
                      }}
                      showChevron={false}
                      divider
                    />
                    <ListRow
                      title="Bank Proof / KYC Document"
                      icon={
                        <FileCheck2
                          size={18}
                          color={
                            kycData.kycDocUrl
                              ? colors.success.solid
                              : colors.slate[400]
                          }
                          strokeWidth={2}
                        />
                      }
                      iconBg={
                        kycData.kycDocUrl ? colors.success.bg : colors.slate[100]
                      }
                      iconBorder={
                        kycData.kycDocUrl
                          ? colors.success.border
                          : colors.slate[200]
                      }
                      badge={{
                        label: kycData.kycDocUrl ? 'Uploaded' : 'Missing',
                        tone: kycData.kycDocUrl ? 'success' : 'neutral',
                      }}
                      showChevron={false}
                    />
                  </Card>
                </View>
              </>
            ) : null}

            {showForm ? (
              <>
                {isResubmitting ? (
                  <Card variant="inset" style={styles.resubmitHeader}>
                    <Text style={styles.resubmitTitle}>
                      Resubmitting KYC Application
                    </Text>
                    <Text style={styles.resubmitDesc}>
                      Re-enter your bank account number carefully and upload
                      fresh, clear JPG/PNG photos for all three documents.
                    </Text>
                  </Card>
                ) : null}

                <View style={styles.section}>
                  <SectionHeader
                    eyebrow="Step 1"
                    title="Bank Account Details"
                  />
                  <Card style={styles.formCard}>
                    <Input
                      label="Account Holder Name"
                      required
                      value={name}
                      onChangeText={(text) => {
                        setName(text);
                        if (errors.name) {
                          setErrors((prev) => ({ ...prev, name: undefined }));
                        }
                      }}
                      placeholder="Full name as per bank passbook"
                      autoCapitalize="words"
                      editable={!submitting}
                      error={errors.name}
                    />

                    <Input
                      label="Bank Account Number"
                      required
                      value={accountNo}
                      onChangeText={(text) => {
                        const digits = text.replace(/\D/g, '');
                        setAccountNo(digits);
                        if (errors.accountNo) {
                          setErrors((prev) => ({
                            ...prev,
                            accountNo: undefined,
                          }));
                        }
                      }}
                      placeholder="Enter 9–18 digit account number"
                      keyboardType="number-pad"
                      autoCorrect={false}
                      autoComplete="off"
                      maxLength={18}
                      editable={!submitting}
                      error={errors.accountNo}
                      leftIcon={
                        <Banknote
                          size={18}
                          color={colors.slate[500]}
                          strokeWidth={2}
                        />
                      }
                    />

                    <Input
                      label="Confirm Account Number"
                      required
                      value={confirmAccountNo}
                      onChangeText={(text) => {
                        const digits = text.replace(/\D/g, '');
                        setConfirmAccountNo(digits);
                        if (errors.confirmAccountNo) {
                          setErrors((prev) => ({
                            ...prev,
                            confirmAccountNo: undefined,
                          }));
                        }
                      }}
                      placeholder="Re-enter bank account number"
                      keyboardType="number-pad"
                      autoCorrect={false}
                      autoComplete="off"
                      maxLength={18}
                      editable={!submitting}
                      error={errors.confirmAccountNo}
                    />

                    <Input
                      label="IFSC Code"
                      required
                      value={ifsc}
                      onChangeText={(text) => {
                        const formatted = text
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '');
                        setIfsc(formatted);
                        if (errors.ifsc) {
                          setErrors((prev) => ({ ...prev, ifsc: undefined }));
                        }
                      }}
                      placeholder="e.g., SBIN0001234"
                      autoCapitalize="characters"
                      autoCorrect={false}
                      maxLength={11}
                      editable={!submitting}
                      error={errors.ifsc}
                      helperText="11 characters: 4 letters, 0, then 6 characters"
                    />

                    <Input
                      label="Branch Name"
                      required
                      value={branch}
                      onChangeText={(text) => {
                        setBranch(text);
                        if (errors.branch) {
                          setErrors((prev) => ({ ...prev, branch: undefined }));
                        }
                      }}
                      placeholder="Enter bank branch name"
                      autoCapitalize="words"
                      editable={!submitting}
                      error={errors.branch}
                    />
                  </Card>
                </View>

                <View style={styles.section}>
                  <SectionHeader
                    eyebrow="Step 2"
                    title="Upload Documents (JPG/PNG Only)"
                    subtitle="PDF files are not supported. All images are automatically compressed."
                  />
                  <Card style={styles.formCard}>
                    {DOC_FIELDS.map((meta, index) => (
                      <View
                        key={meta.key}
                        style={
                          index < DOC_FIELDS.length - 1
                            ? styles.docDivider
                            : undefined
                        }
                      >
                        <DocPickerCard
                          meta={meta}
                          file={docs[meta.key]}
                          error={errors[meta.key]}
                          disabled={submitting}
                          onSelect={() => {
                            void tapLight();
                            setPickerField(meta.key);
                          }}
                          onRemove={() => {
                            setDocs((prev) => ({ ...prev, [meta.key]: null }));
                          }}
                        />
                      </View>
                    ))}
                  </Card>
                </View>

                {submitError ? (
                  <View style={styles.errorBanner} accessibilityRole="alert">
                    <AlertCircle
                      size={18}
                      color={colors.danger.text}
                      strokeWidth={2}
                    />
                    <Text style={styles.errorBannerText}>{submitError}</Text>
                  </View>
                ) : null}

                <View style={styles.submitRow}>
                  <Button
                    title={
                      submitting
                        ? 'Submitting KYC...'
                        : isResubmitting
                          ? 'Resubmit KYC'
                          : 'Submit KYC Application'
                    }
                    variant="primary"
                    fullWidth
                    loading={submitting}
                    disabled={submitting || isOffline}
                    onPress={() => {
                      void handleSubmit();
                    }}
                  />
                  {isResubmitting ? (
                    <Button
                      title="Cancel"
                      variant="secondary"
                      fullWidth
                      disabled={submitting}
                      onPress={() => {
                        setIsResubmitting(false);
                        setErrors({});
                        setSubmitError(null);
                      }}
                    />
                  ) : null}
                </View>

                <Text style={styles.privacyFootnote}>
                  Your bank and identity details are transmitted securely over
                  HTTPS solely for verification and are never logged on this
                  device.
                </Text>
              </>
            ) : null}
          </>
        )}
      </Screen>

      <BottomSheet
        visible={Boolean(pickerField)}
        onClose={() => setPickerField(null)}
        title={activeDocMeta?.title ?? 'Upload Document'}
        subtitle="JPG or PNG image only — ensure text is clearly legible"
      >
        <View style={styles.sheetList}>
          <ListRow
            title="Take Photo"
            subtitle="Capture clearly using your camera"
            icon={<Camera size={19} color={colors.brand.solid} strokeWidth={2} />}
            iconBg={colors.brand.softBg}
            iconBorder={colors.brand.softBorder}
            onPress={() => {
              if (pickerField) {
                void handlePickDocument(pickerField, 'camera');
              }
            }}
            divider
          />
          <ListRow
            title="Choose from Gallery"
            subtitle="Select a clear JPG or PNG image"
            icon={<ImageIcon size={19} color={colors.info.solid} strokeWidth={2} />}
            iconBg={colors.info.bg}
            iconBorder={colors.info.border}
            onPress={() => {
              if (pickerField) {
                void handlePickDocument(pickerField, 'library');
              }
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
  section: {
    gap: spacing.sm,
  },
  statusBanner: {
    padding: spacing.lg,
  },
  statusCard: {
    gap: spacing.md,
  },
  statusCardApproved: {
    borderColor: colors.success.border,
  },
  statusCardPending: {
    borderColor: colors.pending.border,
  },
  statusCardRejected: {
    borderColor: colors.danger.border,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  statusIconWrap: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  statusTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  statusTitle: {
    ...typography.subheading,
  },
  statusSubtitle: {
    ...typography.body,
    fontSize: 14,
    color: colors.text.secondary,
  },
  notesBox: {
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xxs,
  },
  notesBoxDanger: {
    backgroundColor: colors.danger.bg,
    borderColor: colors.danger.border,
  },
  notesBoxNeutral: {
    backgroundColor: colors.slate[50],
    borderColor: colors.slate[200],
  },
  notesLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.slate[700],
  },
  notesLabelDanger: {
    color: colors.danger.text,
  },
  notesText: {
    ...typography.body,
    fontSize: 14,
    color: colors.text.primary,
  },
  summaryCard: {
    overflow: 'hidden',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  summaryRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.slate[200],
  },
  summaryLabel: {
    ...typography.label,
    color: colors.text.muted,
  },
  summaryValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    textAlign: 'right',
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  resubmitHeader: {
    gap: spacing.xxs,
  },
  resubmitTitle: {
    ...typography.subheading,
    fontSize: 15,
  },
  resubmitDesc: {
    ...typography.body,
    fontSize: 14,
    color: colors.text.secondary,
  },
  formCard: {
    gap: spacing.lg,
  },
  docDivider: {
    paddingBottom: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.slate[200],
  },
  docBlock: {
    gap: spacing.xs,
  },
  docTitle: {
    ...typography.label,
    color: colors.slate[800],
    fontFamily: fonts.semiBold,
  },
  required: {
    color: colors.danger.solid,
  },
  docDesc: {
    ...typography.caption,
    marginBottom: spacing.xxs,
  },
  docUploadBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.slate[300],
    backgroundColor: colors.slate[50],
    borderRadius: radius.md,
    padding: spacing.md,
    minHeight: 72,
  },
  docUploadBoxError: {
    borderColor: colors.danger.solid,
    backgroundColor: colors.danger.bg,
  },
  docUploadBoxPressed: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.accent,
  },
  docUploadIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docUploadCopy: {
    flex: 1,
    gap: 2,
  },
  docUploadTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
  },
  docUploadHint: {
    ...typography.caption,
  },
  docPreviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.success.border,
    backgroundColor: colors.success.bg,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
  },
  docThumb: {
    width: 64,
    height: 64,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.white,
  },
  docPreviewInfo: {
    flex: 1,
    gap: 3,
  },
  docReadyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  docReadyText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.success.text,
  },
  docMetaText: {
    ...typography.caption,
    color: colors.slate[600],
  },
  docActionRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: 2,
  },
  docMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  docMiniBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.brand.solid,
  },
  docMiniBtnDanger: {
    color: colors.danger.solid,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger.solid,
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
  successBannerText: {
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
  submitRow: {
    gap: spacing.sm,
  },
  privacyFootnote: {
    ...typography.caption,
    textAlign: 'center',
    paddingHorizontal: spacing.md,
  },
  sheetList: {
    marginHorizontal: -spacing.xl,
  },
});
