import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  CheckCircle2,
  Clock,
  ImagePlus,
  Info,
  QrCode,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react-native';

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
  SectionHeader,
  SegmentedTabs,
  SkeletonList,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  getRazorpayConfig,
  isNativeRazorpayAvailable,
  isPaymentFulfilled,
  pendingPaymentMessage,
  startRazorpayCheckout,
  type RazorpayStage,
} from '@/services/razorpayService';
import {
  MIN_TOPUP_INR,
  TOPUP_PAYMENT_METHODS,
  formatDateTime,
  formatInr,
  getWalletBalance,
  getWalletTopUpHistory,
  roundMoney,
  submitWalletTopUp,
  type TopUpPaymentMethod,
} from '@/services/walletApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import { usePendingPaymentStore } from '@/store/usePendingPaymentStore';
import {
  colors,
  fonts,
  radius,
  spacing,
  statusTone,
  typography,
} from '@/theme/tokens';
import { isValidIndianMobile, normalizeMobile } from '@/utils/format';
import { notifyError, notifySuccess, tapLight, tapMedium } from '@/utils/haptics';
import {
  pickAndCompressImage,
  type CompressedImage,
} from '@/utils/imageUpload';

type TopUpMode = 'online' | 'manual';

const QUICK_AMOUNTS = [300, 500, 1000, 2000, 5000] as const;

const STAGE_LABELS: Record<RazorpayStage, string> = {
  creating: 'Creating secure order…',
  checkout_open: 'Complete payment in checkout…',
  failed_attempt: 'Checking payment status…',
  checking: 'Verifying with payment provider…',
  verifying: 'Confirming your payment…',
  confirming: 'Almost done — updating your wallet…',
};

export default function TopUpScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const queryClient = useQueryClient();

  const userId = user?.userId ?? '';
  const pendingEntries = usePendingPaymentStore((state) =>
    userId ? state.byUser[userId] ?? [] : [],
  );
  const pendingTopUps = useMemo(
    () => pendingEntries.filter((entry) => entry.purpose === 'wallet_topup'),
    [pendingEntries],
  );

  const balanceQuery = useQuery({
    queryKey: queryKeys.wallet.balance,
    queryFn: getWalletBalance,
  });

  const razorpayConfigQuery = useQuery({
    queryKey: queryKeys.razorpayConfig,
    queryFn: getRazorpayConfig,
    staleTime: 60_000,
  });

  const historyQuery = useQuery({
    queryKey: queryKeys.wallet.topUpHistory(),
    queryFn: getWalletTopUpHistory,
  });

  const rzpConfig = razorpayConfigQuery.data;
  const nativeRzpAvailable = isNativeRazorpayAvailable();
  const isOnlineEnabled = Boolean(
    rzpConfig?.enabled &&
      rzpConfig.purposes.includes('wallet_topup') &&
      nativeRzpAvailable,
  );
  const onlineMin = rzpConfig?.topUp.minInr ?? MIN_TOPUP_INR;
  const onlineMax = rzpConfig?.topUp.maxInr ?? 50000;

  const [selectedMode, setSelectedMode] = useState<TopUpMode>('manual');
  const effectiveMode: TopUpMode = isOnlineEnabled ? selectedMode : 'manual';

  // Shared amount state
  const [amountText, setAmountText] = useState('');
  const [amountError, setAmountError] = useState('');

  // Online checkout state
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineStage, setOnlineStage] = useState<RazorpayStage | null>(null);
  const [onlineBanner, setOnlineBanner] = useState<{
    tone: 'success' | 'pending' | 'danger';
    message: string;
  } | null>(null);
  const onlineInFlightRef = useRef(false);

  // Manual form state
  const [paymentMethod, setPaymentMethod] = useState<TopUpPaymentMethod>('UPI');
  const [transactionId, setTransactionId] = useState('');
  const [payerName, setPayerName] = useState(
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim(),
  );
  const [payerMobile, setPayerMobile] = useState(user?.mobile ?? '');
  const [payerEmail, setPayerEmail] = useState(user?.email ?? '');
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [paymentProof, setPaymentProof] = useState<CompressedImage | null>(null);
  const [formError, setFormError] = useState('');
  const [manualSuccessMsg, setManualSuccessMsg] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pickingImage, setPickingImage] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const manualInFlightRef = useRef(false);

  const parsedAmount = useMemo(() => {
    const cleaned = amountText.replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const num = Number(cleaned);
    return Number.isFinite(num) ? roundMoney(num) : 0;
  }, [amountText]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.wallet.topUpHistory(),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.razorpayConfig }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);

  const handlePickProof = async (source: 'library' | 'camera'): Promise<void> => {
    if (pickingImage) return;
    setPickingImage(true);
    setFormError('');
    try {
      void tapLight();
      const image = await pickAndCompressImage({
        source,
        maxWidth: 1280,
        quality: 0.78,
      });
      if (image) {
        setPaymentProof(image);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to select image.',
      );
    } finally {
      setPickingImage(false);
    }
  };

  const handleOnlinePay = async (): Promise<void> => {
    if (onlineInFlightRef.current || onlineBusy || !isOnlineEnabled) return;

    if (parsedAmount < onlineMin || parsedAmount > onlineMax) {
      setAmountError(
        `Enter an amount between ${formatInr(onlineMin)} and ${formatInr(onlineMax)}.`,
      );
      return;
    }

    setAmountError('');
    setOnlineBanner(null);
    onlineInFlightRef.current = true;
    setOnlineBusy(true);
    setOnlineStage('creating');
    void tapMedium();

    try {
      const result = await startRazorpayCheckout({
        purpose: 'wallet_topup',
        payload: { amountInr: parsedAmount },
        userId,
        onStage: (stage) => {
          setOnlineStage(stage);
        },
      });

      if (isPaymentFulfilled(result)) {
        void notifySuccess();
        setOnlineBanner({
          tone: 'success',
          message: `Top-up of ${formatInr(parsedAmount)} confirmed and credited to your Smart Wallet!`,
        });
        setAmountText('');
        void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
      } else {
        setOnlineBanner({
          tone: 'pending',
          message: pendingPaymentMessage(result),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.wallet.topUpHistory(),
        });
      }
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code)
          : 'ERROR';
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message)
          : 'Could not complete online payment.';

      if (code === 'DISMISSED') {
        setOnlineBanner({ tone: 'pending', message });
      } else {
        void notifyError();
        setOnlineBanner({ tone: 'danger', message });
      }
    } finally {
      onlineInFlightRef.current = false;
      setOnlineBusy(false);
      setOnlineStage(null);
    }
  };

  const manualMutation = useMutation({
    retry: 0,
    mutationFn: submitWalletTopUp,
    onSuccess: (res) => {
      void notifySuccess();
      setConfirmOpen(false);
      setManualSuccessMsg(
        res.message ||
          'Top-up request submitted. Your Smart Wallet will be credited after verification.',
      );
      setAmountText('');
      setTransactionId('');
      setAdditionalNotes('');
      setPaymentProof(null);
      setFormError('');
      void queryClient.invalidateQueries({
        queryKey: queryKeys.wallet.topUpHistory(),
      });
    },
    onError: (err) => {
      void notifyError();
      setFormError(
        extractApiError(err, 'Failed to submit top-up request.').message,
      );
    },
    onSettled: () => {
      manualInFlightRef.current = false;
    },
  });

  const validateAndOpenConfirm = (): void => {
    setFormError('');
    setAmountError('');
    setManualSuccessMsg(null);

    if (parsedAmount < MIN_TOPUP_INR) {
      setAmountError(`Minimum top-up amount is ₹${MIN_TOPUP_INR}.`);
      return;
    }
    if (!transactionId.trim() || transactionId.trim().length < 4) {
      setFormError('Please enter a valid Transaction ID / UTR number.');
      return;
    }
    if (!payerName.trim()) {
      setFormError('Please enter the payer name.');
      return;
    }
    const cleanMobile = normalizeMobile(payerMobile);
    if (!isValidIndianMobile(cleanMobile)) {
      setFormError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!payerEmail.trim() || !payerEmail.includes('@')) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!paymentProof) {
      setFormError('Please upload your payment proof screenshot.');
      return;
    }

    void tapLight();
    setConfirmOpen(true);
  };

  const handleConfirmManualSubmit = (): void => {
    if (
      !paymentProof ||
      manualInFlightRef.current ||
      manualMutation.isPending
    ) {
      return;
    }
    manualInFlightRef.current = true;
    void tapMedium();
    manualMutation.mutate({
      paymentProof,
      paymentAmount: parsedAmount,
      paymentMethod,
      transactionId: transactionId.trim(),
      payerName: payerName.trim(),
      payerMobile: normalizeMobile(payerMobile),
      payerEmail: payerEmail.trim(),
      additionalNotes: additionalNotes.trim() || undefined,
    });
  };

  const smartBalance = balanceQuery.data?.smartWalletBalance ?? 0;
  const topUps = historyQuery.data?.data?.topUps ?? [];

  return (
    <Screen
      scroll
      edges={['bottom']}
      keyboardAvoiding
      offline={isOffline}
      refreshing={refreshing}
      onRefresh={() => void handleRefresh()}
      contentContainerStyle={styles.container}
    >
      <Stack.Screen options={{ title: 'Top Up Smart Wallet' }} />

      {/* Current Smart Wallet Balance */}
      <GradientHeroCard variant="brand" rounded="lg" contentStyle={styles.heroInner}>
        <Text style={styles.heroLabel}>Smart Wallet Balance</Text>
        <Text style={styles.heroValue}>{formatInr(smartBalance)}</Text>
        <Text style={styles.heroHint}>
          Use Smart Wallet balance for mobile recharges and instant transfers.
        </Text>
      </GradientHeroCard>

      {/* Pending online payment recovery notice */}
      {pendingTopUps.length > 0 ? (
        <Card style={styles.pendingBanner}>
          <View style={styles.bannerRow}>
            <Clock size={18} color={colors.pending.text} strokeWidth={2.2} />
            <View style={styles.bannerTextCol}>
              <Text style={styles.pendingBannerTitle}>
                We&apos;re confirming your payment — no need to pay again
              </Text>
              <Text style={styles.pendingBannerDesc}>
                Order {pendingTopUps[0].orderId}
                {pendingTopUps[0].amountInr > 0
                  ? ` · ${formatInr(pendingTopUps[0].amountInr)}`
                  : ''}
                . You can check status from the Wallet tab.
              </Text>
            </View>
          </View>
        </Card>
      ) : null}

      {/* Mode Switcher when Razorpay Online Pay is enabled & natively available */}
      {isOnlineEnabled ? (
        <SegmentedTabs
          value={selectedMode}
          onChange={(val) => {
            void tapLight();
            setSelectedMode(val);
            setFormError('');
            setAmountError('');
          }}
          options={[
            { value: 'online', label: 'Online Pay' },
            { value: 'manual', label: 'UPI / Proof Upload' },
          ]}
        />
      ) : (
        <Card variant="inset" style={styles.infoNote}>
          <Info size={16} color={colors.info.solid} strokeWidth={2.2} />
          <Text style={styles.infoNoteText}>
            Manual verification flow is active. Pay via UPI or Bank Transfer
            and upload your screenshot below (min ₹{MIN_TOPUP_INR}).
          </Text>
        </Card>
      )}

      {/* Amount Selection Card */}
      <Card style={styles.card}>
        <Input
          label="Top-Up Amount (₹)"
          required
          placeholder={`Min ₹${effectiveMode === 'online' ? onlineMin : MIN_TOPUP_INR}`}
          keyboardType="decimal-pad"
          value={amountText}
          onChangeText={(text) => {
            setAmountText(text);
            if (amountError) setAmountError('');
          }}
          error={amountError || undefined}
          helperText={
            effectiveMode === 'online'
              ? `Range: ${formatInr(onlineMin)} – ${formatInr(onlineMax)}`
              : `Minimum top-up amount is ₹${MIN_TOPUP_INR}`
          }
        />

        <View style={styles.chipRow}>
          {QUICK_AMOUNTS.map((amt) => {
            const active = parsedAmount === amt;
            return (
              <Pressable
                key={amt}
                onPress={() => {
                  void tapLight();
                  setAmountText(String(amt));
                  setAmountError('');
                }}
                style={({ pressed }) => [
                  styles.amountChip,
                  active && styles.amountChipActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.amountChipText,
                    active && styles.amountChipTextActive,
                  ]}
                >
                  ₹{amt.toLocaleString('en-IN')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* Online Razorpay Flow */}
      {effectiveMode === 'online' ? (
        <Card style={styles.card}>
          <View style={styles.onlineHeader}>
            <View style={styles.onlineIcon}>
              <Zap size={18} color={colors.brand.solid} strokeWidth={2.2} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>Instant Online Top-Up</Text>
              <Text style={styles.cardSubtitle}>
                Pay securely via UPI, card, or net banking. Credited automatically.
              </Text>
            </View>
          </View>

          {onlineBanner ? (
            <View
              style={[
                styles.feedbackBox,
                onlineBanner.tone === 'success'
                  ? styles.feedbackSuccess
                  : onlineBanner.tone === 'pending'
                    ? styles.feedbackPending
                    : styles.feedbackDanger,
              ]}
            >
              <Text
                style={[
                  styles.feedbackText,
                  onlineBanner.tone === 'success'
                    ? { color: colors.success.text }
                    : onlineBanner.tone === 'pending'
                      ? { color: colors.pending.text }
                      : { color: colors.danger.text },
                ]}
              >
                {onlineBanner.message}
              </Text>
            </View>
          ) : null}

          <Button
            title={
              onlineBusy
                ? (onlineStage ? STAGE_LABELS[onlineStage] : 'Processing…')
                : parsedAmount >= onlineMin
                  ? `Pay ${formatInr(parsedAmount)} Online`
                  : 'Pay Online'
            }
            variant="primary"
            fullWidth
            loading={onlineBusy}
            disabled={
              onlineBusy ||
              isOffline ||
              pendingTopUps.length > 0 ||
              parsedAmount < onlineMin ||
              parsedAmount > onlineMax
            }
            leftIcon={
              !onlineBusy ? (
                <ShieldCheck size={18} color={colors.white} strokeWidth={2} />
              ) : undefined
            }
            onPress={() => void handleOnlinePay()}
          />
        </Card>
      ) : (
        /* Manual UPI / Bank Transfer + Screenshot Proof Flow */
        <Card style={styles.card}>
          <View style={styles.onlineHeader}>
            <View style={styles.manualIcon}>
              <QrCode size={18} color={colors.info.solid} strokeWidth={2.2} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>Manual Payment Verification</Text>
              <Text style={styles.cardSubtitle}>
                Transfer using the official YesITryMe QR / UPI from the web portal
                or support team, then submit your proof.
              </Text>
            </View>
          </View>

          <View style={styles.stepsBox}>
            {[
              `1. Send ${parsedAmount >= MIN_TOPUP_INR ? formatInr(parsedAmount) : `₹${MIN_TOPUP_INR}+`} via UPI, Paytm, PhonePe, Google Pay, or Bank Transfer.`,
              '2. Copy the Transaction ID / UTR reference number.',
              '3. Take a clear screenshot and attach it below.',
            ].map((step) => (
              <Text key={step} style={styles.stepText}>
                {step}
              </Text>
            ))}
          </View>

          {manualSuccessMsg ? (
            <View style={[styles.feedbackBox, styles.feedbackSuccess]}>
              <CheckCircle2
                size={16}
                color={colors.success.text}
                strokeWidth={2.2}
              />
              <Text style={[styles.feedbackText, { color: colors.success.text }]}>
                {manualSuccessMsg}
              </Text>
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Payment Method</Text>
            <View style={styles.methodWrap}>
              {TOPUP_PAYMENT_METHODS.map((method) => {
                const active = paymentMethod === method;
                return (
                  <Pressable
                    key={method}
                    onPress={() => {
                      void tapLight();
                      setPaymentMethod(method);
                    }}
                    style={({ pressed }) => [
                      styles.methodChip,
                      active && styles.methodChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.methodChipText,
                        active && styles.methodChipTextActive,
                      ]}
                    >
                      {method}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Input
            label="Transaction ID / UTR Number"
            required
            placeholder="e.g. 412345678901"
            autoCapitalize="characters"
            value={transactionId}
            onChangeText={(text) => {
              setTransactionId(text);
              if (formError) setFormError('');
            }}
          />

          <Input
            label="Payer Name"
            required
            placeholder="Full name as on payment app"
            value={payerName}
            onChangeText={setPayerName}
          />

          <Input
            label="Payer Mobile"
            required
            placeholder="10-digit mobile number"
            keyboardType="phone-pad"
            maxLength={10}
            value={payerMobile}
            onChangeText={(text) => setPayerMobile(normalizeMobile(text))}
          />

          <Input
            label="Payer Email"
            required
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            value={payerEmail}
            onChangeText={setPayerEmail}
          />

          <Input
            label="Additional Notes (Optional)"
            placeholder="Optional details for faster verification"
            value={additionalNotes}
            onChangeText={setAdditionalNotes}
            multiline
            numberOfLines={2}
          />

          {/* Payment Proof Picker */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              Payment Proof Screenshot <Text style={styles.required}>*</Text>
            </Text>

            {paymentProof ? (
              <View style={styles.previewCard}>
                <Image
                  source={{ uri: paymentProof.uri }}
                  style={styles.proofImage}
                  contentFit="cover"
                />
                <View style={styles.proofMeta}>
                  <Text style={styles.proofName} numberOfLines={1}>
                    {paymentProof.name}
                  </Text>
                  <Text style={styles.proofSize}>
                    Compressed JPEG · {paymentProof.width}×{paymentProof.height}
                  </Text>
                  <View style={styles.proofActions}>
                    <Button
                      title="Replace"
                      variant="outline"
                      size="sm"
                      disabled={pickingImage || manualMutation.isPending}
                      onPress={() => void handlePickProof('library')}
                      style={styles.flex}
                    />
                    <Pressable
                      onPress={() => setPaymentProof(null)}
                      accessibilityRole="button"
                      accessibilityLabel="Remove screenshot"
                      style={styles.removeBtn}
                    >
                      <Trash2
                        size={18}
                        color={colors.danger.solid}
                        strokeWidth={2}
                      />
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : (
              <View style={styles.pickerRow}>
                <Button
                  title={pickingImage ? 'Opening…' : 'Gallery'}
                  variant="outline"
                  disabled={pickingImage}
                  leftIcon={
                    <ImagePlus
                      size={18}
                      color={colors.brand.solid}
                      strokeWidth={2}
                    />
                  }
                  onPress={() => void handlePickProof('library')}
                  style={styles.flex}
                />
                <Button
                  title="Camera"
                  variant="secondary"
                  disabled={pickingImage}
                  leftIcon={
                    <Camera
                      size={18}
                      color={colors.slate[700]}
                      strokeWidth={2}
                    />
                  }
                  onPress={() => void handlePickProof('camera')}
                  style={styles.flex}
                />
              </View>
            )}
          </View>

          {formError ? (
            <Text style={styles.errorText} accessibilityRole="alert">
              {formError}
            </Text>
          ) : null}

          <Button
            title="Review & Submit Proof"
            variant="primary"
            fullWidth
            disabled={manualMutation.isPending || isOffline}
            onPress={validateAndOpenConfirm}
          />
        </Card>
      )}

      {/* Recent Top-Up History */}
      <View style={styles.section}>
        <SectionHeader title="Recent Top-Up Requests" />
        {historyQuery.isLoading ? (
          <SkeletonList count={2} />
        ) : historyQuery.isError ? (
          <ErrorState
            title="Could not load history"
            message={extractApiError(historyQuery.error).message}
            onRetry={() => void historyQuery.refetch()}
          />
        ) : topUps.length === 0 ? (
          <Card>
            <EmptyState
              title="No top-up requests yet"
              description="Submitted top-ups and their verification status will appear here."
            />
          </Card>
        ) : (
          <Card padded={false} style={styles.historyCard}>
            {topUps.map((item, index) => (
              <View
                key={item.id}
                style={[
                  styles.historyRow,
                  index < topUps.length - 1 && styles.historyDivider,
                ]}
              >
                <View style={styles.historyTop}>
                  <View style={styles.flex}>
                    <Text style={styles.historyAmount}>
                      {formatInr(item.paymentAmount)}
                    </Text>
                    <Text style={styles.historyMeta}>
                      {item.paymentMethod} · UTR {item.transactionId}
                    </Text>
                  </View>
                  <Badge
                    label={item.status}
                    tone={statusTone(item.status)}
                  />
                </View>
                <Text style={styles.historyDate}>
                  Submitted {formatDateTime(item.submittedAt)}
                </Text>
                {item.status === 'rejected' && item.rejectionReason ? (
                  <Text style={styles.rejectionText}>
                    Reason: {item.rejectionReason}
                  </Text>
                ) : null}
              </View>
            ))}
          </Card>
        )}
      </View>

      {/* Manual Submission Confirmation BottomSheet */}
      <BottomSheet
        visible={confirmOpen}
        onClose={() => {
          if (!manualMutation.isPending) setConfirmOpen(false);
        }}
        title="Confirm Top-Up Proof"
        subtitle="Please verify details before submitting"
        footer={
          <View style={styles.footerRow}>
            <Button
              title="Edit"
              variant="secondary"
              disabled={manualMutation.isPending}
              onPress={() => setConfirmOpen(false)}
              style={styles.flex}
            />
            <Button
              title="Submit Request"
              variant="primary"
              loading={manualMutation.isPending}
              disabled={manualMutation.isPending}
              onPress={handleConfirmManualSubmit}
              style={styles.flex}
            />
          </View>
        }
      >
        <Card variant="inset" style={styles.summaryBox}>
          {[
            ['Amount', formatInr(parsedAmount)],
            ['Method', paymentMethod],
            ['Transaction ID', transactionId.trim()],
            ['Payer', payerName.trim()],
            ['Mobile', normalizeMobile(payerMobile)],
          ].map(([k, v]) => (
            <View key={k} style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{k}</Text>
              <Text style={styles.summaryValue}>{v}</Text>
            </View>
          ))}
        </Card>
        <Text style={styles.sheetNote}>
          Our team reviews proof uploads and credits approved amounts directly to
          your Smart Wallet. Do not submit the same UTR twice.
        </Text>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.78,
  },
  heroInner: {
    padding: spacing.lg,
  },
  heroLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: 'rgba(255,255,255,0.85)',
  },
  heroValue: {
    fontFamily: fonts.bold,
    fontSize: 28,
    color: colors.white,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  heroHint: {
    ...typography.caption,
    color: 'rgba(255,255,255,0.8)',
    marginTop: spacing.xs,
  },
  pendingBanner: {
    backgroundColor: colors.pending.bg,
    borderColor: colors.pending.border,
  },
  bannerRow: {
    flexDirection: 'row',
    gap: spacing.sm + 2,
    alignItems: 'flex-start',
  },
  bannerTextCol: {
    flex: 1,
    gap: 2,
  },
  pendingBannerTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.warning.text,
  },
  pendingBannerDesc: {
    ...typography.caption,
    color: colors.pending.text,
  },
  infoNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  infoNoteText: {
    ...typography.caption,
    color: colors.text.secondary,
    flex: 1,
  },
  card: {
    gap: spacing.md,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  amountChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.slate[100],
    borderWidth: 1,
    borderColor: colors.border,
  },
  amountChipActive: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.solid,
  },
  amountChipText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.slate[700],
    fontVariant: ['tabular-nums'],
  },
  amountChipTextActive: {
    color: colors.brand.solid,
  },
  onlineHeader: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
  },
  onlineIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manualIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.info.bg,
    borderWidth: 1,
    borderColor: colors.info.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    ...typography.subheading,
  },
  cardSubtitle: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: 2,
  },
  stepsBox: {
    backgroundColor: colors.slate[50],
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs + 2,
  },
  stepText: {
    ...typography.caption,
    color: colors.text.secondary,
  },
  fieldGroup: {
    gap: spacing.xs + 2,
  },
  fieldLabel: {
    ...typography.label,
    color: colors.slate[700],
  },
  required: {
    color: colors.danger.solid,
  },
  methodWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  methodChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  methodChipActive: {
    backgroundColor: colors.brand.solid,
    borderColor: colors.brand.solid,
  },
  methodChipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text.primary,
  },
  methodChipTextActive: {
    color: colors.white,
    fontFamily: fonts.semiBold,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  previewCard: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.slate[50],
    alignItems: 'center',
  },
  proofImage: {
    width: 72,
    height: 72,
    borderRadius: radius.sm,
    backgroundColor: colors.slate[200],
  },
  proofMeta: {
    flex: 1,
    gap: spacing.xs,
  },
  proofName: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text.primary,
  },
  proofSize: {
    ...typography.caption,
    color: colors.text.muted,
  },
  proofActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 2,
  },
  removeBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.danger.bg,
    borderWidth: 1,
    borderColor: colors.danger.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedbackBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  feedbackSuccess: {
    backgroundColor: colors.success.bg,
    borderColor: colors.success.border,
  },
  feedbackPending: {
    backgroundColor: colors.pending.bg,
    borderColor: colors.pending.border,
  },
  feedbackDanger: {
    backgroundColor: colors.danger.bg,
    borderColor: colors.danger.border,
  },
  feedbackText: {
    flex: 1,
    ...typography.caption,
    fontFamily: fonts.medium,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger.text,
  },
  section: {
    gap: spacing.md,
  },
  historyCard: {
    overflow: 'hidden',
  },
  historyRow: {
    padding: spacing.lg,
    gap: spacing.xs,
  },
  historyDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  historyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  historyAmount: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  historyMeta: {
    ...typography.caption,
    color: colors.text.secondary,
    marginTop: 2,
  },
  historyDate: {
    ...typography.caption,
    color: colors.text.subtle,
  },
  rejectionText: {
    ...typography.caption,
    color: colors.danger.text,
    marginTop: 2,
  },
  footerRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  summaryBox: {
    gap: spacing.sm,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  summaryLabel: {
    ...typography.label,
    color: colors.text.secondary,
  },
  summaryValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    flexShrink: 1,
    textAlign: 'right',
  },
  sheetNote: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: spacing.md,
  },
});
