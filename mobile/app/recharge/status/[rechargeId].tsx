import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Stack, router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react-native';

import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Screen,
} from '@/components/ui';
import {
  STATUS_POLL_INTERVAL_MS,
  STATUS_POLL_MAX_DURATION_MS,
  findOperatorOption,
  getCircleLabel,
  getRechargeStatusMeta,
  getRechargeTypeLabel,
  isOpenRechargeStatus,
  isTerminalRechargeStatus,
} from '@/constants/recharge';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import { checkRechargeStatus } from '@/services/rechargeApi';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  typography,
} from '@/theme/tokens';
import { formatMoney } from '@/utils/format';
import { notifyError, notifySuccess, tapLight } from '@/utils/haptics';

const RECHARGE_TAB_ROUTE = '/(tabs)/recharge' as Href;
const RECHARGE_HISTORY_ROUTE = '/recharge/history' as Href;

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getDecimalPlaces(value: number): number {
  return Math.abs(value % 1) > 0.001 ? 2 : 0;
}

export default function RechargeStatusScreen(): React.ReactElement {
  const { rechargeId } = useLocalSearchParams<{ rechargeId: string }>();
  const queryClient = useQueryClient();
  const isOffline = useNetworkStore((state) => state.isOffline);

  const safeId = typeof rechargeId === 'string' ? rechargeId : '';

  const [pollState, setPollState] = useState<{
    id: string;
    expired: boolean;
    elapsedSeconds: number;
  }>({ id: safeId, expired: false, elapsedSeconds: 0 });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);

  const pollStartRef = useRef<number>(0);
  const terminalHandledRef = useRef<string | null>(null);

  if (pollState.id !== safeId) {
    setPollState({ id: safeId, expired: false, elapsedSeconds: 0 });
  }

  const pollWindowExpired = pollState.expired;
  const elapsedSeconds = pollState.elapsedSeconds;

  const [heroScale] = useState(() => new Animated.Value(0.85));
  const [pulseScale] = useState(() => new Animated.Value(1));
  const [pulseOpacity] = useState(() => new Animated.Value(0.35));

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {
        // Ignore read error
      });
    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => setReduceMotion(enabled),
    );
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  // Reset poll start timestamp when rechargeId changes
  useEffect(() => {
    pollStartRef.current = Date.now();
    terminalHandledRef.current = null;
  }, [safeId]);

  const statusQuery = useQuery({
    queryKey: queryKeys.recharge.status(safeId),
    queryFn: () => checkRechargeStatus(safeId),
    enabled: Boolean(safeId),
    refetchInterval: (query) => {
      const currentStatus = query.state.data?.data?.status;
      if (isTerminalRechargeStatus(currentStatus)) {
        return false;
      }
      if (
        pollStartRef.current > 0 &&
        Date.now() - pollStartRef.current >= STATUS_POLL_MAX_DURATION_MS
      ) {
        return false;
      }
      return STATUS_POLL_INTERVAL_MS;
    },
    refetchIntervalInBackground: false,
    retry: 1,
  });

  const record = statusQuery.data?.data ?? null;
  const currentStatus = record?.status ?? 'processing';
  const statusMeta = getRechargeStatusMeta(currentStatus);
  const isOpen = isOpenRechargeStatus(currentStatus);
  const isTerminal = isTerminalRechargeStatus(currentStatus);

  // Elapsed timer + 60s auto-poll stop notice
  useEffect(() => {
    if (!record || isTerminal || pollWindowExpired) {
      return;
    }

    if (pollStartRef.current === 0) {
      pollStartRef.current = Date.now();
    }

    const timer = setInterval(() => {
      const elapsed = Date.now() - pollStartRef.current;
      const seconds = Math.floor(elapsed / 1000);
      if (elapsed >= STATUS_POLL_MAX_DURATION_MS) {
        setPollState((prev) => ({
          ...prev,
          expired: true,
          elapsedSeconds: seconds,
        }));
        clearInterval(timer);
      } else {
        setPollState((prev) => ({ ...prev, elapsedSeconds: seconds }));
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [record, isTerminal, pollWindowExpired]);

  // Trigger celebratory / error haptic & refresh wallet + history once on terminal transition
  useEffect(() => {
    if (!record || !isTerminal) return;
    if (terminalHandledRef.current === `${record._id}:${record.status}`) {
      return;
    }
    terminalHandledRef.current = `${record._id}:${record.status}`;

    void queryClient.invalidateQueries({ queryKey: queryKeys.wallet.balance });
    void queryClient.invalidateQueries({ queryKey: queryKeys.recharge.all });

    if (record.status === 'success') {
      void notifySuccess();
    } else if (record.status === 'failed' || record.status === 'cancelled') {
      void notifyError();
    }
  }, [record, isTerminal, queryClient]);

  // Spring pop animation on status change + calm pulse ring while open
  useEffect(() => {
    if (reduceMotion) {
      heroScale.setValue(1);
      pulseScale.setValue(1);
      pulseOpacity.setValue(0);
      return;
    }

    heroScale.setValue(0.8);
    Animated.spring(heroScale, {
      toValue: 1,
      damping: 14,
      stiffness: 220,
      useNativeDriver: true,
    }).start();

    if (isOpen && !pollWindowExpired) {
      pulseScale.setValue(1);
      pulseOpacity.setValue(0.45);
      const loop = Animated.loop(
        Animated.parallel([
          Animated.timing(pulseScale, {
            toValue: 1.55,
            duration: 1500,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(pulseOpacity, {
            toValue: 0,
            duration: 1500,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    }

    pulseOpacity.setValue(0);
    return undefined;
  }, [currentStatus, isOpen, pollWindowExpired, reduceMotion, heroScale, pulseScale, pulseOpacity]);

  const handleManualRefresh = useCallback(async () => {
    void tapLight();
    pollStartRef.current = Date.now();
    setPollState({ id: safeId, expired: false, elapsedSeconds: 0 });
    await statusQuery.refetch();
  }, [safeId, statusQuery]);

  const handleCopy = useCallback(async (key: string, value: string) => {
    void tapLight();
    try {
      await Clipboard.setStringAsync(value);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard failures
    }
  }, []);

  const heroPalette = (() => {
    switch (currentStatus) {
      case 'success':
        return {
          bg: colors.success.bg,
          border: colors.success.border,
          ring: colors.success.solid,
          iconColor: colors.success.solid,
        };
      case 'refunded':
      case 'payment_success':
        return {
          bg: colors.info.bg,
          border: colors.info.border,
          ring: colors.info.solid,
          iconColor: colors.info.solid,
        };
      case 'failed':
      case 'cancelled':
        return {
          bg: colors.danger.bg,
          border: colors.danger.border,
          ring: colors.danger.solid,
          iconColor: colors.danger.solid,
        };
      case 'processing':
      case 'pending':
      default:
        return {
          bg: colors.pending.bg,
          border: colors.pending.border,
          ring: colors.pending.solid,
          iconColor: colors.pending.solid,
        };
    }
  })();

  const renderHeroIcon = (): React.ReactElement => {
    const size = 44;
    switch (currentStatus) {
      case 'success':
        return (
          <CheckCircle2
            size={size}
            color={heroPalette.iconColor}
            strokeWidth={2.2}
          />
        );
      case 'refunded':
        return (
          <RotateCcw
            size={size - 4}
            color={heroPalette.iconColor}
            strokeWidth={2.2}
          />
        );
      case 'failed':
      case 'cancelled':
        return (
          <XCircle size={size} color={heroPalette.iconColor} strokeWidth={2.2} />
        );
      default:
        return (
          <Clock size={size - 2} color={heroPalette.iconColor} strokeWidth={2.2} />
        );
    }
  };

  const opMeta = findOperatorOption(record?.operator);
  const circleLabel = getCircleLabel(record?.circle);
  const originalAmount = record?.amount ?? 0;
  const discountAmount = record?.discountAmount ?? 0;
  const netAmount =
    record?.netAmount && record.netAmount > 0 ? record.netAmount : originalAmount;
  const bonusCoins = record?.rechargeBonusCoins ?? 0;
  const showBonusCoins = currentStatus === 'success' && bonusCoins > 0;

  return (
    <Screen
      scroll
      edges={['bottom']}
      offline={isOffline}
      refreshing={statusQuery.isRefetching && !isOpen}
      onRefresh={() => {
        void handleManualRefresh();
      }}
      contentContainerStyle={styles.container}
    >
      <Stack.Screen
        options={{
          title: 'Recharge Status',
          headerShown: true,
          headerStyle: { backgroundColor: colors.white },
          headerTitleStyle: {
            fontFamily: fonts.semiBold,
            fontSize: 18,
            color: colors.text.primary,
          },
          headerTintColor: colors.text.primary,
          headerShadowVisible: false,
        }}
      />

      {!safeId ? (
        <ErrorState
          title="Invalid recharge reference"
          message="We could not find a recharge ID to check."
          retryLabel="View History"
          onRetry={() => router.replace(RECHARGE_HISTORY_ROUTE)}
        />
      ) : statusQuery.isLoading ? (
        <LoadingState message="Fetching live recharge status…" />
      ) : statusQuery.isError && !record ? (
        <ErrorState
          title="Unable to load status"
          message={extractApiError(
            statusQuery.error,
            'Please refresh or check your Recharge History.',
          ).message}
          retryLabel="Retry"
          onRetry={() => {
            void handleManualRefresh();
          }}
        />
      ) : record ? (
        <>
          {/* Animated Status Hero */}
          <Card style={styles.heroCard}>
            <View style={styles.heroIconContainer}>
              {isOpen && !pollWindowExpired ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.pulseRing,
                    {
                      borderColor: heroPalette.ring,
                      opacity: pulseOpacity,
                      transform: [{ scale: pulseScale }],
                    },
                  ]}
                />
              ) : null}
              <Animated.View
                style={[
                  styles.heroIconCircle,
                  {
                    backgroundColor: heroPalette.bg,
                    borderColor: heroPalette.border,
                    transform: [{ scale: heroScale }],
                  },
                ]}
              >
                {renderHeroIcon()}
              </Animated.View>
            </View>

            <Badge
              label={statusMeta.label}
              tone={statusMeta.tone}
              style={styles.heroBadge}
            />
            <Text style={styles.heroHeadline}>{statusMeta.headline}</Text>
            <Text style={styles.heroAmount}>
              {formatMoney(netAmount, 'INR', getDecimalPlaces(netAmount))}
            </Text>
            <Text style={styles.heroDescription}>
              {pollWindowExpired && isOpen
                ? 'Still waiting for operator confirmation. Your money is safe — tap Refresh Status or check Recharge History shortly.'
                : statusMeta.description}
            </Text>

            {/* Step progress strip for live open recharges */}
            {isOpen ? (
              <View style={styles.progressSteps}>
                <View style={styles.stepItem}>
                  <View style={[styles.stepDot, styles.stepDotDone]} />
                  <Text style={styles.stepTextDone}>Paid</Text>
                </View>
                <View style={[styles.stepLine, styles.stepLineDone]} />
                <View style={styles.stepItem}>
                  <View style={[styles.stepDot, styles.stepDotActive]} />
                  <Text style={styles.stepTextActive}>Operator</Text>
                </View>
                <View style={styles.stepLine} />
                <View style={styles.stepItem}>
                  <View style={styles.stepDot} />
                  <Text style={styles.stepText}>Confirmed</Text>
                </View>
              </View>
            ) : null}

            {isOpen && !pollWindowExpired ? (
              <Text style={styles.pollingHint}>
                Auto-checking every 4s • {elapsedSeconds}s elapsed
              </Text>
            ) : null}

            {isOpen && pollWindowExpired ? (
              <Button
                title="Refresh Status"
                variant="outline"
                size="sm"
                loading={statusQuery.isFetching}
                leftIcon={
                  <RefreshCw size={15} color={colors.brand.solid} strokeWidth={2.2} />
                }
                onPress={() => {
                  void handleManualRefresh();
                }}
                style={styles.refreshBtn}
              />
            ) : null}
          </Card>

          {/* Bonus Coins Celebration Card */}
          {showBonusCoins ? (
            <Card variant="accent" style={styles.bonusCard}>
              <View style={styles.bonusIconCircle}>
                <Coins size={22} color={colors.brand.solid} strokeWidth={2.2} />
              </View>
              <View style={styles.bonusTextWrap}>
                <Text style={styles.bonusTitle}>
                  +{bonusCoins} Bonus Coins Earned!
                </Text>
                <Text style={styles.bonusSubtitle}>
                  Credited automatically to your Coins Wallet for this recharge.
                </Text>
              </View>
            </Card>
          ) : null}

          {/* Failure / Refund Context Card */}
          {record.failureReason || record.refundReason ? (
            <Card
              style={[
                styles.noticeCard,
                currentStatus === 'refunded'
                  ? styles.noticeInfo
                  : styles.noticeDanger,
              ]}
            >
              <ShieldCheck
                size={18}
                color={
                  currentStatus === 'refunded'
                    ? colors.info.text
                    : colors.danger.text
                }
                strokeWidth={2.2}
              />
              <View style={styles.noticeTextWrap}>
                <Text
                  style={[
                    styles.noticeTitle,
                    {
                      color:
                        currentStatus === 'refunded'
                          ? colors.info.text
                          : colors.danger.text,
                    },
                  ]}
                >
                  {currentStatus === 'refunded'
                    ? 'Refund Details'
                    : 'Status Details'}
                </Text>
                <Text style={styles.noticeBody}>
                  {record.refundReason || record.failureReason}
                </Text>
              </View>
            </Card>
          ) : null}

          {/* Receipt Breakdown Card */}
          <Card style={styles.receiptCard}>
            <Text style={styles.receiptTitle}>Transaction Details</Text>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>
                {record.rechargeType === 'dth' ? 'Subscriber ID' : 'Mobile Number'}
              </Text>
              <Text style={styles.detailValue}>{record.mobileNumber}</Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Operator</Text>
              <Text style={styles.detailValue}>
                {opMeta?.label ?? record.operator}
              </Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Type</Text>
              <Text style={styles.detailValue}>
                {getRechargeTypeLabel(record.rechargeType)}
              </Text>
            </View>

            {circleLabel ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Circle</Text>
                <Text style={styles.detailValue}>{circleLabel}</Text>
              </View>
            ) : null}

            <View style={styles.divider} />

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Face Value</Text>
              <Text style={styles.detailValue}>
                {formatMoney(originalAmount, 'INR', 2)}
              </Text>
            </View>

            {discountAmount > 0 ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>
                  Active-Member Discount
                  {record.discountPercentage
                    ? ` (${record.discountPercentage}%)`
                    : ''}
                </Text>
                <Text style={[styles.detailValue, styles.discountValue]}>
                  −{formatMoney(discountAmount, 'INR', 2)}
                </Text>
              </View>
            ) : null}

            <View style={styles.detailRow}>
              <Text style={styles.detailLabelStrong}>Paid via Smart Wallet</Text>
              <Text style={styles.detailValueStrong}>
                {formatMoney(netAmount, 'INR', 2)}
              </Text>
            </View>

            <View style={styles.divider} />

            {record.aiTopUpOrderId ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Order ID</Text>
                <Pressable
                  onPress={() => {
                    void handleCopy('orderId', record.aiTopUpOrderId ?? '');
                  }}
                  style={styles.copyValueBtn}
                  hitSlop={6}
                >
                  <Text style={styles.detailValueMono} numberOfLines={1}>
                    {record.aiTopUpOrderId}
                  </Text>
                  <Copy size={13} color={colors.slate[500]} strokeWidth={2} />
                </Pressable>
              </View>
            ) : null}

            {copiedKey === 'orderId' ? (
              <Text style={styles.copiedCaption}>Order ID copied</Text>
            ) : null}

            {record.aiTopUpTransactionId ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Operator Ref</Text>
                <Pressable
                  onPress={() => {
                    void handleCopy('txnId', record.aiTopUpTransactionId ?? '');
                  }}
                  style={styles.copyValueBtn}
                  hitSlop={6}
                >
                  <Text style={styles.detailValueMono} numberOfLines={1}>
                    {record.aiTopUpTransactionId}
                  </Text>
                  <Copy size={13} color={colors.slate[500]} strokeWidth={2} />
                </Pressable>
              </View>
            ) : null}

            {copiedKey === 'txnId' ? (
              <Text style={styles.copiedCaption}>Operator Ref copied</Text>
            ) : null}

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Initiated</Text>
              <Text style={styles.detailValueMuted}>
                {formatDateTime(record.createdAt)}
              </Text>
            </View>

            {record.rechargeCompletedAt ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Completed</Text>
                <Text style={styles.detailValueMuted}>
                  {formatDateTime(record.rechargeCompletedAt)}
                </Text>
              </View>
            ) : null}

            {record.refundedAt ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Refunded</Text>
                <Text style={styles.detailValueMuted}>
                  {formatDateTime(record.refundedAt)}
                </Text>
              </View>
            ) : null}
          </Card>

          {/* Footer actions */}
          <View style={styles.actions}>
            {!isTerminal && !pollWindowExpired ? (
              <Button
                title="Refresh Status"
                variant="outline"
                fullWidth
                loading={statusQuery.isFetching}
                leftIcon={
                  <RefreshCw size={16} color={colors.brand.solid} strokeWidth={2.2} />
                }
                onPress={() => {
                  void handleManualRefresh();
                }}
              />
            ) : null}

            <Button
              title="Recharge Again"
              variant="primary"
              fullWidth
              onPress={() => router.replace(RECHARGE_TAB_ROUTE)}
            />

            <Button
              title="View Recharge History"
              variant="secondary"
              fullWidth
              leftIcon={
                <History size={16} color={colors.slate[800]} strokeWidth={2} />
              }
              onPress={() => router.push(RECHARGE_HISTORY_ROUTE)}
            />
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
    gap: spacing.lg,
  },
  heroCard: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.xl,
    gap: spacing.xs + 2,
  },
  heroIconContainer: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  pulseRing: {
    position: 'absolute',
    width: 78,
    height: 78,
    borderRadius: radius.full,
    borderWidth: 3,
  },
  heroIconCircle: {
    width: 78,
    height: 78,
    borderRadius: radius.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.subtle,
  },
  heroBadge: {
    alignSelf: 'center',
    marginBottom: 2,
  },
  heroHeadline: {
    ...typography.title,
    textAlign: 'center',
  },
  heroAmount: {
    fontFamily: fonts.bold,
    fontSize: 32,
    lineHeight: 38,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  heroDescription: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
    marginTop: spacing.xs,
    maxWidth: 320,
  },
  progressSteps: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    maxWidth: 260,
    marginTop: spacing.lg,
  },
  stepItem: {
    alignItems: 'center',
    gap: 4,
  },
  stepDot: {
    width: 10,
    height: 10,
    borderRadius: radius.full,
    backgroundColor: colors.slate[200],
  },
  stepDotDone: {
    backgroundColor: colors.success.solid,
  },
  stepDotActive: {
    backgroundColor: colors.pending.solid,
  },
  stepLine: {
    flex: 1,
    height: 2,
    backgroundColor: colors.slate[200],
    marginHorizontal: spacing.xs,
    marginBottom: 16,
  },
  stepLineDone: {
    backgroundColor: colors.success.solid,
  },
  stepText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.slate[400],
  },
  stepTextDone: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.success.text,
  },
  stepTextActive: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.pending.text,
  },
  pollingHint: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text.muted,
    marginTop: spacing.sm,
    fontVariant: ['tabular-nums'],
  },
  refreshBtn: {
    marginTop: spacing.md,
  },
  bonusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  bonusIconCircle: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bonusTextWrap: {
    flex: 1,
    gap: 2,
  },
  bonusTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brand.softText,
  },
  bonusSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.text.secondary,
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    padding: spacing.md,
  },
  noticeInfo: {
    backgroundColor: colors.info.bg,
    borderColor: colors.info.border,
  },
  noticeDanger: {
    backgroundColor: colors.danger.bg,
    borderColor: colors.danger.border,
  },
  noticeTextWrap: {
    flex: 1,
    gap: 2,
  },
  noticeTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
  },
  noticeBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.slate[700],
  },
  receiptCard: {
    gap: spacing.sm + 2,
  },
  receiptTitle: {
    ...typography.subheading,
    color: colors.text.primary,
    marginBottom: spacing.xs,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  detailLabel: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text.muted,
  },
  detailLabelStrong: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
  },
  detailValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  detailValueStrong: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brand.solid,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  detailValueMuted: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text.secondary,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  discountValue: {
    color: colors.success.text,
  },
  copyValueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '62%',
  },
  detailValueMono: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.slate[700],
    fontVariant: ['tabular-nums'],
  },
  copiedCaption: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.success.text,
    textAlign: 'right',
    marginTop: -6,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
  },
  actions: {
    gap: spacing.sm + 2,
  },
});
