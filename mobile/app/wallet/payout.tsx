import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  Circle,
  Clock,
  Smartphone,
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
  MIN_PAYOUT_INR,
  calculatePayoutPreview,
  formatDateTime,
  formatInr,
  formatPaymentMethodLabel,
  formatWithdrawalTypeLabel,
  getPayoutEligibility,
  getPayoutHistory,
  getWalletBalance,
  requestPayout,
  roundMoney,
  type PayoutPaymentDetails,
  type PayoutPaymentMethod,
  type PayoutRecord,
} from '@/services/walletApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  spacing,
  statusTone,
  typography,
} from '@/theme/tokens';
import { notifyError, notifySuccess, tapLight, tapMedium } from '@/utils/haptics';

type PayoutTab = 'withdraw' | 'history';

const QUICK_AMOUNTS = [200, 500, 1000, 2500] as const;

function maskAccountNumber(num?: string): string {
  if (!num) return '—';
  const cleaned = num.trim();
  if (cleaned.length <= 4) return cleaned;
  return `${'•'.repeat(Math.max(0, cleaned.length - 4))}${cleaned.slice(-4)}`;
}

export default function PayoutScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<PayoutTab>('withdraw');
  const [amountText, setAmountText] = useState('');
  const [paymentMethod, setPaymentMethod] =
    useState<PayoutPaymentMethod>('bank_transfer');
  const [accountHolderName, setAccountHolderName] = useState(
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim(),
  );
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [formError, setFormError] = useState('');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<PayoutRecord | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const inFlightRef = useRef(false);

  const balanceQuery = useQuery({
    queryKey: queryKeys.wallet.balance,
    queryFn: getWalletBalance,
  });

  const eligibilityQuery = useQuery({
    queryKey: queryKeys.payouts.eligibility,
    queryFn: getPayoutEligibility,
  });

  const historyQuery = useQuery({
    queryKey: queryKeys.payouts.history({ limit: 50 }),
    queryFn: () => getPayoutHistory(50),
  });

  const balance = balanceQuery.data?.balance ?? 0;
  const eligibility = eligibilityQuery.data;
  const withdrawableAmount = eligibility?.withdrawableAmount ?? 0;
  const activeIncome = eligibility?.activeIncome ?? 0;
  const passiveIncome = eligibility?.passiveIncome ?? 0;
  const conditions = eligibility?.conditions;

  const payouts = historyQuery.data?.payouts ?? [];
  const hasPendingPayout = payouts.some(
    (p) => (p.status || '').toLowerCase() === 'pending',
  );

  const parsedAmount = useMemo(() => {
    const cleaned = amountText.replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const num = Number(cleaned);
    return Number.isFinite(num) ? roundMoney(num) : 0;
  }, [amountText]);

  const preview = useMemo(
    () => calculatePayoutPreview(parsedAmount),
    [parsedAmount],
  );

  const payoutMutation = useMutation({
    retry: 0,
    mutationFn: requestPayout,
    onSuccess: (res) => {
      void notifySuccess();
      setConfirmOpen(false);
      setSuccessMsg(
        res.message || 'Payout request submitted successfully for review.',
      );
      setAmountText('');
      setFormError('');
      void queryClient.invalidateQueries({ queryKey: queryKeys.payouts.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tds.all });
      setTab('history');
    },
    onError: (err) => {
      void notifyError();
      setFormError(
        extractApiError(err, 'Could not submit payout request.').message,
      );
    },
    onSettled: () => {
      inFlightRef.current = false;
    },
  });

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([
        balanceQuery.refetch(),
        eligibilityQuery.refetch(),
        historyQuery.refetch(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [balanceQuery, eligibilityQuery, historyQuery]);

  const buildPaymentDetails = (): PayoutPaymentDetails => {
    if (paymentMethod === 'bank_transfer') {
      return {
        accountHolderName: accountHolderName.trim(),
        accountNumber: accountNumber.trim(),
        ifscCode: ifscCode.trim().toUpperCase(),
      };
    }
    if (paymentMethod === 'upi') {
      return {
        upiId: upiId.trim(),
        ...(accountHolderName.trim()
          ? { accountHolderName: accountHolderName.trim() }
          : {}),
      };
    }
    return {
      accountHolderName: accountHolderName.trim(),
    };
  };

  const handleReviewPayout = (): void => {
    setFormError('');
    setSuccessMsg(null);

    if (hasPendingPayout) {
      setFormError(
        'You already have a pending payout request. Please wait for it to be processed.',
      );
      return;
    }

    if (!eligibility?.isEligible || withdrawableAmount <= 0) {
      setFormError(
        'You are not currently eligible for withdrawal. Please check the requirements below.',
      );
      return;
    }

    if (parsedAmount < MIN_PAYOUT_INR) {
      setFormError(`Minimum withdrawal amount is ₹${MIN_PAYOUT_INR}.`);
      return;
    }

    if (parsedAmount > withdrawableAmount) {
      setFormError(
        `Amount exceeds your withdrawable limit (${formatInr(withdrawableAmount)}).`,
      );
      return;
    }

    if (parsedAmount > balance) {
      setFormError(
        `Insufficient wallet balance (${formatInr(balance)} available).`,
      );
      return;
    }

    if (paymentMethod === 'bank_transfer') {
      if (!accountHolderName.trim()) {
        setFormError('Enter the account holder name.');
        return;
      }
      if (!accountNumber.trim() || accountNumber.trim().length < 6) {
        setFormError('Enter a valid bank account number.');
        return;
      }
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(ifscCode.trim())) {
        setFormError('Enter a valid 11-character IFSC code (e.g. SBIN0001234).');
        return;
      }
    } else if (paymentMethod === 'upi') {
      if (!upiId.trim() || !upiId.includes('@')) {
        setFormError('Enter a valid UPI ID (e.g. name@upi).');
        return;
      }
    } else if (!accountHolderName.trim()) {
      setFormError('Enter the recipient name for cash payout.');
      return;
    }

    void tapLight();
    setConfirmOpen(true);
  };

  const handleConfirmPayout = (): void => {
    if (inFlightRef.current || payoutMutation.isPending) return;
    inFlightRef.current = true;
    void tapMedium();
    payoutMutation.mutate({
      amount: parsedAmount,
      paymentMethod,
      paymentDetails: buildPaymentDetails(),
    });
  };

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
      <Stack.Screen options={{ title: 'Payouts' }} />

      <SegmentedTabs
        value={tab}
        onChange={(next) => {
          void tapLight();
          setTab(next);
        }}
        options={[
          { value: 'withdraw', label: 'Withdraw' },
          {
            value: 'history',
            label: 'History',
            badge: payouts.length > 0 ? payouts.length : undefined,
          },
        ]}
      />

      {successMsg ? (
        <Pressable
          onPress={() => setSuccessMsg(null)}
          style={styles.successBanner}
        >
          <CheckCircle2 size={18} color={colors.success.text} strokeWidth={2.2} />
          <Text style={styles.successText}>{successMsg}</Text>
        </Pressable>
      ) : null}

      {tab === 'withdraw' ? (
        eligibilityQuery.isLoading && !eligibility ? (
          <SkeletonList count={3} />
        ) : eligibilityQuery.isError && !eligibility ? (
          <ErrorState
            title="Could not check eligibility"
            message={extractApiError(eligibilityQuery.error).message}
            onRetry={() => void handleRefresh()}
          />
        ) : (
          <>
            {/* Hero Balance & Withdrawable Card */}
            <GradientHeroCard variant="brand" rounded="xl">
              <View style={styles.heroTopRow}>
                <Badge
                  label={
                    eligibility?.isEligible ? 'Eligible to Withdraw' : 'Not Eligible Yet'
                  }
                  tone={eligibility?.isEligible ? 'success' : 'pending'}
                />
              </View>
              <Text style={styles.heroLabel}>Withdrawable Amount</Text>
              <Text style={styles.heroValue}>
                {formatInr(withdrawableAmount)}
              </Text>
              <View style={styles.heroBreakdownRow}>
                <View style={styles.heroMiniCol}>
                  <Text style={styles.heroMiniLabel}>Main Balance</Text>
                  <Text style={styles.heroMiniVal}>{formatInr(balance)}</Text>
                </View>
                <View style={styles.heroMiniCol}>
                  <Text style={styles.heroMiniLabel}>Active Income</Text>
                  <Text style={styles.heroMiniVal}>{formatInr(activeIncome)}</Text>
                </View>
                <View style={styles.heroMiniCol}>
                  <Text style={styles.heroMiniLabel}>Passive Income</Text>
                  <Text style={styles.heroMiniVal}>{formatInr(passiveIncome)}</Text>
                </View>
              </View>
            </GradientHeroCard>

            {hasPendingPayout ? (
              <Card style={styles.pendingBanner}>
                <View style={styles.pendingRow}>
                  <Clock size={18} color={colors.pending.text} strokeWidth={2.2} />
                  <Text style={styles.pendingText}>
                    You already have a pending payout request. New requests are
                    paused until it is reviewed.
                  </Text>
                </View>
              </Card>
            ) : null}

            {/* Eligibility Checklist */}
            <Card style={styles.card}>
              <SectionHeader
                title="Passive Income Eligibility"
                subtitle="Active income can always be withdrawn above ₹200"
              />
              <View style={styles.checkList}>
                <View style={styles.checkRow}>
                  {conditions?.hasMinimumReferrals ? (
                    <CheckCircle2
                      size={18}
                      color={colors.success.solid}
                      strokeWidth={2.2}
                    />
                  ) : (
                    <Circle size={18} color={colors.slate[300]} strokeWidth={2} />
                  )}
                  <Text style={styles.checkLabel}>
                    Direct Referrals (min 10)
                  </Text>
                  <Text style={styles.checkCount}>
                    {conditions?.totalReferrals ?? 0} / 10
                  </Text>
                </View>
                <View style={styles.checkRow}>
                  {conditions?.hasMinimumCoursePurchases ? (
                    <CheckCircle2
                      size={18}
                      color={colors.success.solid}
                      strokeWidth={2.2}
                    />
                  ) : (
                    <Circle size={18} color={colors.slate[300]} strokeWidth={2} />
                  )}
                  <Text style={styles.checkLabel}>
                    Referrals with Course Purchase (min 7)
                  </Text>
                  <Text style={styles.checkCount}>
                    {conditions?.referralsWithCoursePurchases ?? 0} / 7
                  </Text>
                </View>
              </View>
            </Card>

            {/* Withdrawal Request Form */}
            <Card style={styles.card}>
              <SectionHeader
                title="Request Payout"
                subtitle="Min ₹200 · 10% admin charge · 2% TDS · 88% net"
              />

              <Input
                label="Amount (₹)"
                required
                placeholder={`Min ₹${MIN_PAYOUT_INR}`}
                keyboardType="decimal-pad"
                value={amountText}
                onChangeText={(text) => {
                  setAmountText(text);
                  if (formError) setFormError('');
                }}
                helperText={`Available to withdraw: ${formatInr(withdrawableAmount)}`}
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
                        setFormError('');
                      }}
                      style={({ pressed }) => [
                        styles.chip,
                        active && styles.chipActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[styles.chipText, active && styles.chipTextActive]}
                      >
                        ₹{amt}
                      </Text>
                    </Pressable>
                  );
                })}
                {withdrawableAmount >= MIN_PAYOUT_INR ? (
                  <Pressable
                    onPress={() => {
                      void tapLight();
                      setAmountText(String(Math.floor(withdrawableAmount)));
                      setFormError('');
                    }}
                    style={({ pressed }) => [
                      styles.chip,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.chipText}>Max</Text>
                  </Pressable>
                ) : null}
              </View>

              {/* Live Charge Preview */}
              {parsedAmount >= MIN_PAYOUT_INR ? (
                <Card variant="inset" style={styles.previewBox}>
                  <Text style={styles.previewTitle}>Estimated Breakdown</Text>
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>Gross Amount</Text>
                    <Text style={styles.breakdownValue}>
                      {formatInr(preview.grossAmount)}
                    </Text>
                  </View>
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>Admin Charge (10%)</Text>
                    <Text style={[styles.breakdownValue, styles.dangerText]}>
                      -{formatInr(preview.adminCharge)}
                    </Text>
                  </View>
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>TDS (2%)</Text>
                    <Text style={[styles.breakdownValue, styles.dangerText]}>
                      -{formatInr(preview.tds)}
                    </Text>
                  </View>
                  <View style={styles.breakdownDivider} />
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownTotalLabel}>
                      You Receive (88% Net)
                    </Text>
                    <Text style={styles.breakdownTotalValue}>
                      {formatInr(preview.netAmount)}
                    </Text>
                  </View>
                </Card>
              ) : null}

              {/* Payment Method */}
              <View style={styles.methodSection}>
                <Text style={styles.fieldLabel}>Payment Method</Text>
                <View style={styles.methodRow}>
                  {[
                    {
                      value: 'bank_transfer' as const,
                      label: 'Bank',
                      icon: (active: boolean) => (
                        <Building2
                          size={16}
                          color={active ? colors.white : colors.slate[600]}
                          strokeWidth={2}
                        />
                      ),
                    },
                    {
                      value: 'upi' as const,
                      label: 'UPI',
                      icon: (active: boolean) => (
                        <Smartphone
                          size={16}
                          color={active ? colors.white : colors.slate[600]}
                          strokeWidth={2}
                        />
                      ),
                    },
                    {
                      value: 'cash' as const,
                      label: 'Cash',
                      icon: (active: boolean) => (
                        <Banknote
                          size={16}
                          color={active ? colors.white : colors.slate[600]}
                          strokeWidth={2}
                        />
                      ),
                    },
                  ].map((m) => {
                    const active = paymentMethod === m.value;
                    return (
                      <Pressable
                        key={m.value}
                        onPress={() => {
                          void tapLight();
                          setPaymentMethod(m.value);
                          setFormError('');
                        }}
                        style={({ pressed }) => [
                          styles.methodBtn,
                          active && styles.methodBtnActive,
                          pressed && styles.pressed,
                        ]}
                      >
                        {m.icon(active)}
                        <Text
                          style={[
                            styles.methodText,
                            active && styles.methodTextActive,
                          ]}
                        >
                          {m.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {paymentMethod === 'bank_transfer' ? (
                <>
                  <Input
                    label="Account Holder Name"
                    required
                    placeholder="Name as on bank account"
                    value={accountHolderName}
                    onChangeText={setAccountHolderName}
                  />
                  <Input
                    label="Account Number"
                    required
                    placeholder="Bank account number"
                    keyboardType="number-pad"
                    value={accountNumber}
                    onChangeText={setAccountNumber}
                  />
                  <Input
                    label="IFSC Code"
                    required
                    placeholder="e.g. SBIN0001234"
                    autoCapitalize="characters"
                    maxLength={11}
                    value={ifscCode}
                    onChangeText={(text) => setIfscCode(text.toUpperCase())}
                  />
                </>
              ) : paymentMethod === 'upi' ? (
                <>
                  <Input
                    label="UPI ID"
                    required
                    placeholder="e.g. name@ybl"
                    autoCapitalize="none"
                    value={upiId}
                    onChangeText={setUpiId}
                  />
                  <Input
                    label="Account Holder Name (Optional)"
                    placeholder="Registered name"
                    value={accountHolderName}
                    onChangeText={setAccountHolderName}
                  />
                </>
              ) : (
                <Input
                  label="Recipient Name"
                  required
                  placeholder="Full name"
                  value={accountHolderName}
                  onChangeText={setAccountHolderName}
                />
              )}

              {formError ? (
                <Text style={styles.errorText} accessibilityRole="alert">
                  {formError}
                </Text>
              ) : null}

              <Button
                title="Review Payout"
                variant="primary"
                fullWidth
                disabled={payoutMutation.isPending || isOffline || hasPendingPayout}
                onPress={handleReviewPayout}
              />
            </Card>
          </>
        )
      ) : (
        /* History Tab */
        historyQuery.isLoading ? (
          <SkeletonList count={4} />
        ) : historyQuery.isError ? (
          <ErrorState
            title="Could not load payout history"
            message={extractApiError(historyQuery.error).message}
            onRetry={() => void handleRefresh()}
          />
        ) : payouts.length === 0 ? (
          <Card>
            <EmptyState
              title="No payout requests yet"
              description="Submitted withdrawals and their approval status will appear here."
              actionLabel="Request Payout"
              onAction={() => setTab('withdraw')}
            />
          </Card>
        ) : (
          <Card padded={false} style={styles.listCard}>
            {payouts.map((item, idx) => (
              <Pressable
                key={item._id}
                onPress={() => {
                  void tapLight();
                  setSelectedRecord(item);
                }}
                style={({ pressed }) => [
                  styles.historyRow,
                  idx < payouts.length - 1 && styles.historyDivider,
                  pressed && styles.historyPressed,
                ]}
              >
                <View style={styles.historyTop}>
                  <View style={styles.flex}>
                    <Text style={styles.historyNet}>
                      {formatInr(item.netAmount)}{' '}
                      <Text style={styles.historyGrossSub}>
                        net of {formatInr(item.amount)}
                      </Text>
                    </Text>
                    <Text style={styles.historyMeta}>
                      {formatWithdrawalTypeLabel(
                        item.withdrawalType,
                        item.fundType,
                        item.incomeType,
                      )}{' '}
                      · {formatPaymentMethodLabel(item.paymentMethod)}
                    </Text>
                  </View>
                  <Badge label={item.status} tone={statusTone(item.status)} />
                </View>
                <Text style={styles.historyDate}>
                  {formatDateTime(item.requestDate || item.createdAt)}
                </Text>
              </Pressable>
            ))}
          </Card>
        )
      )}

      {/* Itemized Confirmation BottomSheet */}
      <BottomSheet
        visible={confirmOpen}
        onClose={() => {
          if (!payoutMutation.isPending) setConfirmOpen(false);
        }}
        title="Confirm Payout Breakdown"
        subtitle="Review charges carefully before confirming"
        footer={
          <View style={styles.footerRow}>
            <Button
              title="Edit"
              variant="secondary"
              disabled={payoutMutation.isPending}
              onPress={() => setConfirmOpen(false)}
              style={styles.flex}
            />
            <Button
              title="Confirm Payout"
              variant="primary"
              loading={payoutMutation.isPending}
              disabled={payoutMutation.isPending}
              onPress={handleConfirmPayout}
              style={styles.flex}
            />
          </View>
        }
      >
        <Card variant="inset" style={styles.previewBox}>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>Gross Amount</Text>
            <Text style={styles.breakdownValue}>
              {formatInr(preview.grossAmount)}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>Admin Charge (10%)</Text>
            <Text style={[styles.breakdownValue, styles.dangerText]}>
              -{formatInr(preview.adminCharge)}
            </Text>
          </View>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>TDS (2%)</Text>
            <Text style={[styles.breakdownValue, styles.dangerText]}>
              -{formatInr(preview.tds)}
            </Text>
          </View>
          <View style={styles.breakdownDivider} />
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownTotalLabel}>Net You Receive (88%)</Text>
            <Text style={styles.breakdownTotalValue}>
              {formatInr(preview.netAmount)}
            </Text>
          </View>
        </Card>

        <Card variant="default" style={styles.destBox}>
          <View style={styles.breakdownRow}>
            <Text style={styles.breakdownLabel}>Method</Text>
            <Text style={styles.breakdownValue}>
              {formatPaymentMethodLabel(paymentMethod)}
            </Text>
          </View>
          {paymentMethod === 'bank_transfer' ? (
            <>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Account Holder</Text>
                <Text style={styles.breakdownValue}>
                  {accountHolderName.trim()}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Account No.</Text>
                <Text style={styles.breakdownValue}>
                  {maskAccountNumber(accountNumber)}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>IFSC</Text>
                <Text style={styles.breakdownValue}>
                  {ifscCode.trim().toUpperCase()}
                </Text>
              </View>
            </>
          ) : paymentMethod === 'upi' ? (
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>UPI ID</Text>
              <Text style={styles.breakdownValue}>{upiId.trim()}</Text>
            </View>
          ) : (
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Recipient</Text>
              <Text style={styles.breakdownValue}>
                {accountHolderName.trim()}
              </Text>
            </View>
          )}
        </Card>

        <View style={styles.warningBox}>
          <AlertTriangle
            size={16}
            color={colors.warning.text}
            strokeWidth={2.2}
          />
          <Text style={styles.warningText}>
            Your wallet balance is deducted only after admin approves this
            payout request. Final charges are computed by the server.
          </Text>
        </View>

        {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
      </BottomSheet>

      {/* Payout History Detail Sheet */}
      <BottomSheet
        visible={selectedRecord !== null}
        onClose={() => setSelectedRecord(null)}
        title="Payout Details"
        subtitle={
          selectedRecord
            ? formatDateTime(selectedRecord.requestDate || selectedRecord.createdAt)
            : undefined
        }
      >
        {selectedRecord ? (
          <Card variant="inset" style={styles.previewBox}>
            {[
              [
                'Source',
                formatWithdrawalTypeLabel(
                  selectedRecord.withdrawalType,
                  selectedRecord.fundType,
                  selectedRecord.incomeType,
                ),
              ],
              ['Status', selectedRecord.status],
              [
                'Payment Method',
                formatPaymentMethodLabel(selectedRecord.paymentMethod),
              ],
              ['Gross Amount', formatInr(selectedRecord.amount)],
              ['Admin Charge (10%)', `-${formatInr(selectedRecord.adminCharge)}`],
              ['TDS (2%)', `-${formatInr(selectedRecord.tds)}`],
              ['Net Amount (88%)', formatInr(selectedRecord.netAmount)],
              ...(selectedRecord.paymentDetails?.upiId
                ? [['UPI ID', selectedRecord.paymentDetails.upiId]]
                : []),
              ...(selectedRecord.paymentDetails?.accountNumber
                ? [
                    [
                      'Account',
                      maskAccountNumber(selectedRecord.paymentDetails.accountNumber),
                    ],
                  ]
                : []),
              ...(selectedRecord.paymentDetails?.ifscCode
                ? [['IFSC', selectedRecord.paymentDetails.ifscCode]]
                : []),
              ...(selectedRecord.processedDate
                ? [
                    [
                      'Processed On',
                      formatDateTime(selectedRecord.processedDate),
                    ],
                  ]
                : []),
              ...(selectedRecord.adminNotes
                ? [['Notes', selectedRecord.adminNotes]]
                : []),
            ].map(([label, value]) => (
              <View key={label} style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>{label}</Text>
                <Text style={[styles.breakdownValue, styles.detailRight]}>
                  {value}
                </Text>
              </View>
            ))}
          </Card>
        ) : null}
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
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.success.bg,
    borderColor: colors.success.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  successText: {
    flex: 1,
    ...typography.caption,
    fontFamily: fonts.medium,
    color: colors.success.text,
  },
  heroTopRow: {
    marginBottom: spacing.md,
  },
  heroLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.85)',
  },
  heroValue: {
    fontFamily: fonts.bold,
    fontSize: 32,
    color: colors.white,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  heroBreakdownRow: {
    flexDirection: 'row',
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.2)',
    gap: spacing.sm,
  },
  heroMiniCol: {
    flex: 1,
    gap: 2,
  },
  heroMiniLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: 'rgba(255,255,255,0.78)',
  },
  heroMiniVal: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  pendingBanner: {
    backgroundColor: colors.pending.bg,
    borderColor: colors.pending.border,
  },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  pendingText: {
    flex: 1,
    ...typography.caption,
    fontFamily: fonts.medium,
    color: colors.warning.text,
  },
  card: {
    gap: spacing.md,
  },
  checkList: {
    gap: spacing.sm + 2,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  checkLabel: {
    flex: 1,
    ...typography.label,
    color: colors.text.primary,
  },
  checkCount: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text.secondary,
    fontVariant: ['tabular-nums'],
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.slate[100],
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.solid,
  },
  chipText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.slate[700],
    fontVariant: ['tabular-nums'],
  },
  chipTextActive: {
    color: colors.brand.solid,
  },
  previewBox: {
    gap: spacing.sm,
  },
  previewTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text.primary,
    marginBottom: 2,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  breakdownLabel: {
    ...typography.label,
    color: colors.text.secondary,
  },
  breakdownValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  detailRight: {
    flexShrink: 1,
    textAlign: 'right',
  },
  dangerText: {
    color: colors.danger.text,
  },
  breakdownDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderStrong,
    marginVertical: spacing.xs,
  },
  breakdownTotalLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
  },
  breakdownTotalValue: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.success.text,
    fontVariant: ['tabular-nums'],
  },
  methodSection: {
    gap: spacing.xs + 2,
  },
  fieldLabel: {
    ...typography.label,
    color: colors.slate[700],
  },
  methodRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  methodBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingVertical: spacing.md - 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  methodBtnActive: {
    backgroundColor: colors.brand.solid,
    borderColor: colors.brand.solid,
  },
  methodText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text.primary,
  },
  methodTextActive: {
    color: colors.white,
  },
  destBox: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.warning.bg,
    borderColor: colors.warning.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  warningText: {
    flex: 1,
    ...typography.caption,
    color: colors.warning.text,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger.text,
  },
  footerRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  listCard: {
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
  historyPressed: {
    backgroundColor: colors.slate[50],
  },
  historyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  historyNet: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  historyGrossSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text.muted,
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
});
