import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, router, type Href } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Phone,
  Send,
  User as UserIcon,
} from 'lucide-react-native';

import {
  BottomSheet,
  Button,
  Card,
  GradientHeroCard,
  Input,
  Screen,
  SegmentedTabs,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  formatInr,
  getWalletBalance,
  roundMoney,
  transferSmartWallet,
  type WalletTransferResponse,
} from '@/services/walletApi';
import { useNetworkStore } from '@/store/useNetworkStore';
import { colors, fonts, radius, spacing, typography } from '@/theme/tokens';
import { isValidIndianMobile, normalizeMobile } from '@/utils/format';
import { notifyError, notifySuccess, tapLight, tapMedium } from '@/utils/haptics';

type RecipientMode = 'mobile' | 'userId';

const QUICK_AMOUNTS = [50, 100, 200, 500, 1000] as const;

export default function TransferScreen(): React.ReactElement {
  const isOffline = useNetworkStore((state) => state.isOffline);
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<RecipientMode>('mobile');
  const [recipientMobile, setRecipientMobile] = useState('');
  const [recipientUserId, setRecipientUserId] = useState('');
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [receipt, setReceipt] = useState<WalletTransferResponse | null>(null);
  const inFlightRef = useRef(false);

  const balanceQuery = useQuery({
    queryKey: queryKeys.wallet.balance,
    queryFn: getWalletBalance,
  });

  const smartBalance = balanceQuery.data?.smartWalletBalance ?? 0;

  const parsedAmount = useMemo(() => {
    const cleaned = amountText.replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const num = Number(cleaned);
    return Number.isFinite(num) ? roundMoney(num) : 0;
  }, [amountText]);

  const transferMutation = useMutation({
    retry: 0,
    mutationFn: transferSmartWallet,
    onSuccess: (res) => {
      void notifySuccess();
      setConfirmOpen(false);
      setReceipt(res);
      setError('');
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.all });
    },
    onError: (err) => {
      void notifyError();
      setError(
        extractApiError(err, 'Transfer failed. Please check details and try again.')
          .message,
      );
    },
    onSettled: () => {
      inFlightRef.current = false;
    },
  });

  const recipientDisplay =
    mode === 'mobile' ? normalizeMobile(recipientMobile) : recipientUserId.trim();

  const handleReview = (): void => {
    setError('');
    if (mode === 'mobile') {
      const mobile = normalizeMobile(recipientMobile);
      if (!isValidIndianMobile(mobile)) {
        setError('Enter a valid 10-digit recipient mobile number.');
        return;
      }
    } else if (!recipientUserId.trim()) {
      setError('Enter the recipient User ID.');
      return;
    }

    if (parsedAmount <= 0) {
      setError('Enter an amount greater than ₹0.');
      return;
    }
    if (balanceQuery.data && parsedAmount > smartBalance) {
      setError(
        `Insufficient Smart Wallet balance (${formatInr(smartBalance)} available).`,
      );
      return;
    }

    void tapLight();
    setConfirmOpen(true);
  };

  const handleConfirmSend = (): void => {
    if (inFlightRef.current || transferMutation.isPending) return;
    inFlightRef.current = true;
    void tapMedium();
    transferMutation.mutate({
      ...(mode === 'mobile'
        ? { recipientMobile: normalizeMobile(recipientMobile) }
        : { recipientUserId: recipientUserId.trim() }),
      amount: parsedAmount,
      note: note.trim() || undefined,
    });
  };

  const resetForm = (): void => {
    setReceipt(null);
    setRecipientMobile('');
    setRecipientUserId('');
    setAmountText('');
    setNote('');
    setError('');
  };

  if (receipt) {
    return (
      <Screen scroll edges={['bottom']} offline={isOffline} contentContainerStyle={styles.container}>
        <Stack.Screen options={{ title: 'Transfer Sent' }} />
        <Card style={styles.receiptCard}>
          <View style={styles.successCircle}>
            <CheckCircle2 size={34} color={colors.success.solid} strokeWidth={2.2} />
          </View>
          <Text style={styles.receiptTitle}>Transfer Successful</Text>
          <Text style={styles.receiptSubtitle}>
            {receipt.message || 'Amount has been sent to the recipient.'}
          </Text>

          <Card variant="inset" style={styles.summaryBox}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Recipient</Text>
              <Text style={styles.summaryValue}>
                {receipt.recipient?.name ||
                  receipt.recipient?.mobile ||
                  receipt.recipient?.userId ||
                  recipientDisplay}
              </Text>
            </View>
            {receipt.recipient?.userId ? (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>User ID</Text>
                <Text style={styles.summaryValue}>{receipt.recipient.userId}</Text>
              </View>
            ) : null}
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Amount Sent</Text>
              <Text style={[styles.summaryValue, styles.amountHighlight]}>
                {formatInr(parsedAmount)}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Reference</Text>
              <Text style={styles.summaryValue} selectable>
                {receipt.reference}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Updated Balance</Text>
              <Text style={styles.summaryValue}>{formatInr(receipt.balance)}</Text>
            </View>
          </Card>

          <View style={styles.receiptActions}>
            <Button
              title="Send Another"
              variant="primary"
              fullWidth
              onPress={resetForm}
            />
            <Button
              title="View Transactions"
              variant="outline"
              fullWidth
              onPress={() => router.replace('/wallet/transactions' as Href)}
            />
            <Button
              title="Back to Wallet"
              variant="ghost"
              fullWidth
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/(tabs)/wallet' as Href);
                }
              }}
            />
          </View>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      scroll
      edges={['bottom']}
      keyboardAvoiding
      offline={isOffline}
      contentContainerStyle={styles.container}
    >
      <Stack.Screen options={{ title: 'Send Money' }} />

      <GradientHeroCard variant="brand" rounded="lg" contentStyle={styles.heroInner}>
        <Text style={styles.heroLabel}>Available Smart Wallet Balance</Text>
        <Text style={styles.heroValue}>{formatInr(smartBalance)}</Text>
        <Text style={styles.heroHint}>
          Zero fee instant transfer to another YesITryMe member.
        </Text>
      </GradientHeroCard>

      <Card style={styles.card}>
        <Text style={styles.sectionLabel}>Find Recipient By</Text>
        <SegmentedTabs
          value={mode}
          onChange={(val) => {
            void tapLight();
            setMode(val);
            setError('');
          }}
          options={[
            { value: 'mobile', label: 'Mobile Number' },
            { value: 'userId', label: 'User ID' },
          ]}
        />

        {mode === 'mobile' ? (
          <Input
            label="Recipient Mobile Number"
            required
            placeholder="10-digit mobile number"
            keyboardType="phone-pad"
            maxLength={10}
            value={recipientMobile}
            onChangeText={(text) => {
              setRecipientMobile(normalizeMobile(text));
              if (error) setError('');
            }}
            leftIcon={<Phone size={18} color={colors.slate[400]} strokeWidth={2} />}
          />
        ) : (
          <Input
            label="Recipient User ID"
            required
            placeholder="e.g. YITM123456"
            autoCapitalize="characters"
            value={recipientUserId}
            onChangeText={(text) => {
              setRecipientUserId(text);
              if (error) setError('');
            }}
            leftIcon={
              <UserIcon size={18} color={colors.slate[400]} strokeWidth={2} />
            }
          />
        )}

        <Input
          label="Amount (₹)"
          required
          placeholder="Enter amount"
          keyboardType="decimal-pad"
          value={amountText}
          onChangeText={(text) => {
            setAmountText(text);
            if (error) setError('');
          }}
          helperText={`Available: ${formatInr(smartBalance)}`}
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
                  setError('');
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
        </View>

        <Input
          label="Note (Optional)"
          placeholder="Add a message for the recipient"
          value={note}
          onChangeText={setNote}
          maxLength={160}
        />

        {error ? (
          <Text style={styles.errorText} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}

        <Button
          title={
            parsedAmount > 0
              ? `Review Transfer · ${formatInr(parsedAmount)}`
              : 'Review Transfer'
          }
          variant="primary"
          fullWidth
          disabled={transferMutation.isPending || isOffline}
          leftIcon={<Send size={17} color={colors.white} strokeWidth={2} />}
          onPress={handleReview}
        />
      </Card>

      <BottomSheet
        visible={confirmOpen}
        onClose={() => {
          if (!transferMutation.isPending) setConfirmOpen(false);
        }}
        title="Confirm Transfer"
        subtitle="Transfers are instant and cannot be reversed"
        footer={
          <View style={styles.footerRow}>
            <Button
              title="Cancel"
              variant="secondary"
              disabled={transferMutation.isPending}
              onPress={() => setConfirmOpen(false)}
              style={styles.flex}
            />
            <Button
              title="Send Now"
              variant="primary"
              loading={transferMutation.isPending}
              disabled={transferMutation.isPending}
              onPress={handleConfirmSend}
              style={styles.flex}
            />
          </View>
        }
      >
        <Card variant="inset" style={styles.summaryBox}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>
              {mode === 'mobile' ? 'Mobile' : 'User ID'}
            </Text>
            <Text style={styles.summaryValue}>{recipientDisplay}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Transfer Amount</Text>
            <Text style={[styles.summaryValue, styles.amountHighlight]}>
              {formatInr(parsedAmount)}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Remaining Balance</Text>
            <Text style={styles.summaryValue}>
              {formatInr(Math.max(0, smartBalance - parsedAmount))}
            </Text>
          </View>
          {note.trim() ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Note</Text>
              <Text style={styles.summaryValue}>{note.trim()}</Text>
            </View>
          ) : null}
        </Card>

        <View style={styles.warningBox}>
          <AlertTriangle
            size={16}
            color={colors.warning.text}
            strokeWidth={2.2}
          />
          <Text style={styles.warningText}>
            Please double-check the recipient details. Final validation is
            performed by the server.
          </Text>
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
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
  card: {
    gap: spacing.md,
  },
  sectionLabel: {
    ...typography.label,
    color: colors.slate[700],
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
  errorText: {
    ...typography.caption,
    color: colors.danger.text,
  },
  footerRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  summaryBox: {
    width: '100%',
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
    fontVariant: ['tabular-nums'],
  },
  amountHighlight: {
    color: colors.brand.solid,
    fontFamily: fonts.bold,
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
    marginBottom: spacing.sm,
  },
  warningText: {
    flex: 1,
    ...typography.caption,
    color: colors.warning.text,
  },
  receiptCard: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xxl,
  },
  successCircle: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.success.bg,
    borderWidth: 1,
    borderColor: colors.success.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptTitle: {
    ...typography.title,
    textAlign: 'center',
  },
  receiptSubtitle: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  receiptActions: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
});
