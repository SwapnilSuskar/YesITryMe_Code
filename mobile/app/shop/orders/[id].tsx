import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { Stack, router, useLocalSearchParams, type Href } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  Package,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Truck,
  Upload,
  XCircle,
} from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthGateCard } from '@/components/AuthGateCard';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Screen,
  SkeletonCard,
} from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import { queryKeys } from '@/services/queries';
import {
  getRazorpayConfig,
  getRazorpayOrderStatus,
  isNativeRazorpayAvailable,
  isPaymentSettled,
  pendingPaymentMessage,
  RAZORPAY_STAGES,
  startRazorpayCheckout,
  type RazorpayCheckoutError,
  type RazorpayStage,
} from '@/services/razorpayService';
import {
  fetchProductOrderById,
  formatOrderDate,
  getOrderStatusMeta,
  PAYMENT_METHODS,
  submitProductOrderPaymentProof,
  type PaymentMethod,
  type ProductOrder,
} from '@/services/shopApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import { usePendingPaymentStore } from '@/store/usePendingPaymentStore';
import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  typography,
} from '@/theme/tokens';
import { formatAmount, formatMoney } from '@/utils/format';
import { notifyError, notifySuccess, tapLight } from '@/utils/haptics';
import {
  pickAndCompressImage,
  type CompressedImage,
} from '@/utils/imageUpload';

function getStageMessage(stage: RazorpayStage | null): string {
  switch (stage) {
    case RAZORPAY_STAGES.CREATING:
      return 'Preparing secure checkout…';
    case RAZORPAY_STAGES.CHECKOUT_OPEN:
      return 'Complete payment in Razorpay window…';
    case RAZORPAY_STAGES.CHECKING:
      return 'Checking payment status…';
    case RAZORPAY_STAGES.VERIFYING:
      return 'Verifying your payment…';
    case RAZORPAY_STAGES.CONFIRMING:
      return 'Confirming your order…';
    default:
      return 'Starting online payment…';
  }
}

interface OrderStepperProps {
  order: ProductOrder;
}

function OrderStatusTracker({ order }: OrderStepperProps): React.ReactElement {
  if (order.status === 'rejected' || order.status === 'cancelled') {
    const isRejected = order.status === 'rejected';
    return (
      <View style={styles.terminalStatusBanner}>
        <View style={styles.terminalIconWrap}>
          <XCircle size={22} color={colors.danger.solid} strokeWidth={2.2} />
        </View>
        <View style={styles.terminalTextWrap}>
          <Text style={styles.terminalTitle}>
            {isRejected ? 'Payment Rejected' : 'Order Cancelled'}
          </Text>
          <Text style={styles.terminalSub}>
            {isRejected
              ? order.rejectionReason ||
                'Your submitted payment could not be verified. Please contact support or place a new order.'
              : 'This order has been cancelled.'}
          </Text>
        </View>
      </View>
    );
  }

  const currentStep =
    order.status === 'confirmed'
      ? 2
      : order.status === 'payment_submitted'
        ? 1
        : 0;

  const steps = [
    { key: 'placed', label: 'Order Placed' },
    {
      key: 'payment',
      label:
        order.paymentGateway === 'razorpay' ? 'Paid Online' : 'Proof Submitted',
    },
    { key: 'confirmed', label: 'Confirmed' },
  ];

  return (
    <Card style={styles.trackerCard}>
      <View style={styles.trackerRow}>
        {steps.map((step, index) => {
          const completed = index <= currentStep;
          const isLast = index === steps.length - 1;
          return (
            <React.Fragment key={step.key}>
              <View style={styles.trackerStep}>
                <View
                  style={[
                    styles.trackerCircle,
                    completed && styles.trackerCircleActive,
                    order.status === 'confirmed' &&
                      completed &&
                      styles.trackerCircleSuccess,
                  ]}
                >
                  {completed ? (
                    <Check size={13} color={colors.white} strokeWidth={2.8} />
                  ) : (
                    <Text style={styles.trackerIndex}>{index + 1}</Text>
                  )}
                </View>
                <Text
                  style={[
                    styles.trackerLabel,
                    completed && styles.trackerLabelActive,
                  ]}
                  numberOfLines={2}
                >
                  {step.label}
                </Text>
              </View>

              {!isLast ? (
                <View
                  style={[
                    styles.trackerLine,
                    index < currentStep && styles.trackerLineActive,
                    order.status === 'confirmed' &&
                      index < currentStep &&
                      styles.trackerLineSuccess,
                  ]}
                />
              ) : null}
            </React.Fragment>
          );
        })}
      </View>
    </Card>
  );
}

export default function OrderDetailScreen(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Array.isArray(id) ? id[0] : id ?? '';
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const user = useAuthStore((state) => state.user);
  const isOffline = useNetworkStore((state) => state.isOffline);
  const pendingByUser = usePendingPaymentStore((state) => state.byUser);
  const clearPending = usePendingPaymentStore((state) => state.clearPending);

  const [copiedOrderNum, setCopiedOrderNum] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [transactionId, setTransactionId] = useState('');
  const [payerNotes, setPayerNotes] = useState('');
  const [proofFile, setProofFile] = useState<CompressedImage | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  const [razorpayStage, setRazorpayStage] = useState<RazorpayStage | null>(null);
  const [razorpayBusy, setRazorpayBusy] = useState(false);
  const [razorpayNotice, setRazorpayNotice] = useState<{
    tone: 'info' | 'warning' | 'danger' | 'success';
    message: string;
  } | null>(null);
  const [pendingPollMessage, setPendingPollMessage] = useState<string | null>(
    null,
  );
  const [isPollingPending, setIsPollingPending] = useState(false);

  const proofInFlightRef = useRef(false);
  const razorpayInFlightRef = useRef(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nativeRazorpayAvailable = useMemo(
    () => isNativeRazorpayAvailable(),
    [],
  );

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const orderQuery = useQuery({
    queryKey: queryKeys.orders.byId(orderId),
    queryFn: () => fetchProductOrderById(orderId),
    enabled: isAuthenticated && Boolean(orderId),
    staleTime: 10_000,
  });

  const razorpayConfigQuery = useQuery({
    queryKey: queryKeys.razorpayConfig,
    queryFn: getRazorpayConfig,
    enabled: isAuthenticated,
    staleTime: 5 * 60_000,
  });

  const order = orderQuery.data;
  const userId = user?.userId ?? '';

  const matchingPendingEntry = useMemo(() => {
    if (!userId || !order?._id) return null;
    const entries = pendingByUser[userId] ?? [];
    return (
      entries.find(
        (entry) =>
          entry.purpose === 'product_order' && entry.referenceId === order._id,
      ) ?? null
    );
  }, [pendingByUser, userId, order]);

  // If the order is already confirmed or rejected/cancelled, clean up any stale pending marker.
  useEffect(() => {
    if (!order || !matchingPendingEntry || !userId) return;
    if (order.status !== 'awaiting_payment') {
      clearPending(userId, matchingPendingEntry.orderId);
    }
  }, [order, matchingPendingEntry, userId, clearPending]);

  // Poll Razorpay order status when reopening an order with a pending online payment.
  const checkPendingStatusOnce = useCallback(
    async (rzpOrderId: string) => {
      try {
        const view = await getRazorpayOrderStatus(rzpOrderId, true);
        if (!view) return false;

        if (isPaymentSettled(view.status)) {
          if (userId) {
            clearPending(userId, rzpOrderId);
          }
          if (view.status === 'fulfilled') {
            setPendingPollMessage(null);
            setRazorpayNotice({
              tone: 'success',
              message: 'Payment confirmed! Refreshing your order details.',
            });
          } else {
            setPendingPollMessage(pendingPaymentMessage(view));
          }
          await orderQuery.refetch();
          void queryClient.invalidateQueries({ queryKey: queryKeys.orders.all });
          return true;
        }

        setPendingPollMessage(pendingPaymentMessage(view));
        return false;
      } catch {
        return false;
      }
    },
    [userId, clearPending, orderQuery, queryClient],
  );

  useEffect(() => {
    if (!matchingPendingEntry || !order || order.status !== 'awaiting_payment') {
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    const maxAttempts = 10;

    const poll = async (): Promise<void> => {
      if (cancelled) return;
      setIsPollingPending(true);
      attempts += 1;
      const settled = await checkPendingStatusOnce(matchingPendingEntry.orderId);
      if (cancelled || settled || attempts >= maxAttempts) {
        if (!cancelled) {
          setIsPollingPending(false);
        }
        return;
      }
      timer = setTimeout(() => {
        void poll();
      }, 3500);
    };

    const kickoff = setTimeout(() => {
      void poll();
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(kickoff);
      if (timer) clearTimeout(timer);
    };
  }, [matchingPendingEntry, order, checkPendingStatusOnce]);

  const proofMutation = useMutation({
    mutationFn: async () => {
      if (!order || !proofFile) {
        throw new Error('Please attach your payment screenshot.');
      }
      return submitProductOrderPaymentProof({
        orderId: order._id,
        paymentMethod,
        transactionId,
        payerNotes,
        file: proofFile,
      });
    },
    retry: 0,
    onSuccess: (updatedOrder) => {
      proofInFlightRef.current = false;
      setProofFile(null);
      setTransactionId('');
      setPayerNotes('');
      setProofError(null);
      void notifySuccess();
      queryClient.setQueryData(queryKeys.orders.byId(updatedOrder._id), updatedOrder);
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.all });
    },
    onError: (err) => {
      proofInFlightRef.current = false;
      void notifyError();
      const info = extractApiError(
        err,
        'Failed to submit payment proof. Please try again.',
      );
      setProofError(info.message);
    },
  });

  const handleCopyOrderNumber = useCallback(async () => {
    if (!order?.orderNumber) return;
    void tapLight();
    try {
      await Clipboard.setStringAsync(order.orderNumber);
      setCopiedOrderNum(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopiedOrderNum(false), 1800);
    } catch {
      Alert.alert('Order Number', order.orderNumber);
    }
  }, [order]);

  const handleOpenUpiApp = useCallback(async () => {
    if (!order?.upiPayUri) return;
    void tapLight();
    try {
      const supported = await Linking.canOpenURL(order.upiPayUri);
      if (!supported) {
        Alert.alert(
          'No UPI app found',
          'Could not open a UPI app automatically. Please scan the QR code using PhonePe, Google Pay, or Paytm, then upload your payment screenshot below.',
        );
        return;
      }
      await Linking.openURL(order.upiPayUri);
    } catch {
      Alert.alert(
        'Could not open UPI app',
        'Please scan the QR code above with any UPI app and submit your payment screenshot below.',
      );
    }
  }, [order]);

  const handlePickProof = useCallback(async (source: 'library' | 'camera') => {
    void tapLight();
    setProofError(null);
    try {
      const image = await pickAndCompressImage({
        source,
        maxWidth: 1280,
        quality: 0.78,
      });
      if (image) {
        setProofFile(image);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to pick image.';
      setProofError(message);
    }
  }, []);

  const handleSubmitProof = useCallback(() => {
    if (proofInFlightRef.current || proofMutation.isPending) return;

    if (!transactionId.trim()) {
      setProofError('Please enter your UPI / Bank Transaction ID (UTR).');
      void notifyError();
      return;
    }
    if ((order?.amountPayable ?? 0) >= 0.01 && !proofFile) {
      setProofError('Please attach a screenshot of your payment confirmation.');
      void notifyError();
      return;
    }

    setProofError(null);
    proofInFlightRef.current = true;
    proofMutation.mutate();
  }, [proofMutation, transactionId, order, proofFile]);

  const handleRazorpayPay = useCallback(async () => {
    if (!order || razorpayInFlightRef.current || razorpayBusy) return;
    void tapLight();
    setRazorpayNotice(null);
    razorpayInFlightRef.current = true;
    setRazorpayBusy(true);
    setRazorpayStage(RAZORPAY_STAGES.CREATING);

    try {
      const result = await startRazorpayCheckout({
        purpose: 'product_order',
        payload: {
          productOrderId: order._id,
          referenceId: order._id,
        },
        userId: user?.userId,
        onStage: (stage) => {
          setRazorpayStage(stage);
        },
      });

      await orderQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.all });

      if (result.status === 'fulfilled') {
        void notifySuccess();
        setRazorpayNotice({
          tone: 'success',
          message: 'Payment received and your order is now confirmed!',
        });
      } else {
        setRazorpayNotice({
          tone: 'info',
          message: pendingPaymentMessage(result),
        });
      }
    } catch (err) {
      const rzpErr = err as RazorpayCheckoutError;
      if (rzpErr?.code === 'DISMISSED') {
        setRazorpayNotice({
          tone: 'warning',
          message: rzpErr.message || 'Payment cancelled. You have not been charged.',
        });
      } else {
        void notifyError();
        setRazorpayNotice({
          tone: 'danger',
          message:
            rzpErr?.message ||
            'Could not complete online payment. You can also pay via the UPI QR code below.',
        });
      }
    } finally {
      razorpayInFlightRef.current = false;
      setRazorpayBusy(false);
      setRazorpayStage(null);
    }
  }, [order, razorpayBusy, user, orderQuery, queryClient]);

  const statusMeta = getOrderStatusMeta(order?.status);
  const razorpayEnabled = Boolean(
    razorpayConfigQuery.data?.enabled &&
      razorpayConfigQuery.data.purposes.includes('product_order') &&
      nativeRazorpayAvailable &&
      (order?.amountPayable ?? 0) >= 1,
  );

  const hasActivePendingRazorpay = Boolean(
    matchingPendingEntry && order?.status === 'awaiting_payment',
  );
  const showPaymentSection = Boolean(
    order &&
      order.status === 'awaiting_payment' &&
      order.amountPayable > 0 &&
      !order.razorpayPaymentId &&
      !hasActivePendingRazorpay,
  );

  const bottomPadding = Math.max(insets.bottom, spacing.xxl);

  return (
    <Screen
      edges={[]}
      offline={isOffline}
      keyboardAvoiding
      style={styles.screen}
    >
      <Stack.Screen
        options={{
          title: order?.orderNumber || 'Order Details',
          headerBackTitle: 'Orders',
          headerStyle: { backgroundColor: colors.white },
          headerTitleStyle: {
            fontFamily: fonts.semiBold,
            fontSize: 16,
            color: colors.text.primary,
          },
          headerShadowVisible: true,
        }}
      />

      {!isAuthenticated ? (
        <ScrollView contentContainerStyle={styles.authGateWrap}>
          <AuthGateCard
            title="Sign in to view this order"
            description="Order payment options, bills, and delivery details are private to your account."
            icon={<Package size={24} color={colors.brand.solid} strokeWidth={2} />}
          />
        </ScrollView>
      ) : orderQuery.isLoading ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <SkeletonCard lines={2} showAvatar={false} showHeaderBadge />
          <SkeletonCard lines={4} showAvatar={false} />
          <SkeletonCard lines={3} showAvatar={false} />
        </ScrollView>
      ) : orderQuery.isError ? (
        <ErrorState
          title="Could not load order"
          message={
            extractApiError(orderQuery.error, 'Order details are unavailable.')
              .message
          }
          onRetry={() => void orderQuery.refetch()}
        />
      ) : !order ? (
        <EmptyState
          icon={<Package size={28} color={colors.slate[400]} strokeWidth={1.7} />}
          title="Order not found"
          description="We could not find this order in your account."
          actionLabel="View My Orders"
          onAction={() => router.replace('/shop/orders' as Href)}
        />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: bottomPadding },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={orderQuery.isRefetching}
              onRefresh={() => {
                void orderQuery.refetch();
                if (matchingPendingEntry) {
                  void checkPendingStatusOnce(matchingPendingEntry.orderId);
                }
              }}
              colors={[colors.brand.solid]}
              tintColor={colors.brand.solid}
            />
          }
        >
          {/* Header Order Summary */}
          <Card style={styles.headerCard}>
            <View style={styles.headerTopRow}>
              <View style={styles.headerLeft}>
                <View style={styles.orderNumRow}>
                  <Text style={styles.orderNumText}>{order.orderNumber}</Text>
                  <Pressable
                    onPress={() => void handleCopyOrderNumber()}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Copy order number"
                    style={styles.copyChip}
                  >
                    {copiedOrderNum ? (
                      <>
                        <Check size={12} color={colors.success.text} strokeWidth={2.6} />
                        <Text style={styles.copyChipSuccess}>Copied</Text>
                      </>
                    ) : (
                      <>
                        <Copy size={12} color={colors.slate[600]} strokeWidth={2.2} />
                        <Text style={styles.copyChipText}>Copy</Text>
                      </>
                    )}
                  </Pressable>
                </View>
                <Text style={styles.orderDateText}>
                  Placed {formatOrderDate(order.createdAt)}
                </Text>
              </View>

              <Badge
                label={hasActivePendingRazorpay ? 'Confirming…' : statusMeta.label}
                tone={hasActivePendingRazorpay ? 'info' : statusMeta.tone}
              />
            </View>
          </Card>

          {/* Status Stepper */}
          <OrderStatusTracker order={order} />

          {/* Pending Online Payment Banner — NEVER ask user to pay twice! */}
          {hasActivePendingRazorpay ? (
            <Card style={styles.pendingBannerCard}>
              <View style={styles.pendingBannerTop}>
                <View style={styles.pendingIconWrap}>
                  {isPollingPending ? (
                    <ActivityIndicator size="small" color={colors.info.solid} />
                  ) : (
                    <Clock size={20} color={colors.info.solid} strokeWidth={2.2} />
                  )}
                </View>
                <View style={styles.pendingTextWrap}>
                  <Text style={styles.pendingTitle}>
                    Confirming your online payment
                  </Text>
                  <Text style={styles.pendingDesc}>
                    {pendingPollMessage ||
                      "We're checking your payment with Razorpay. Please do not pay again — your order will update automatically once confirmed."}
                  </Text>
                </View>
              </View>

              <Button
                title={isPollingPending ? 'Checking status…' : 'Refresh Status'}
                variant="outline"
                size="sm"
                disabled={isPollingPending}
                onPress={() => {
                  if (matchingPendingEntry) {
                    void checkPendingStatusOnce(matchingPendingEntry.orderId);
                  }
                  void orderQuery.refetch();
                }}
                leftIcon={
                  <RefreshCw size={14} color={colors.brand.solid} strokeWidth={2.2} />
                }
              />
            </Card>
          ) : null}

          {/* Confirmed Success Card */}
          {order.status === 'confirmed' ? (
            <Card style={styles.confirmedCard}>
              <CheckCircle2
                size={24}
                color={colors.success.solid}
                strokeWidth={2.2}
              />
              <View style={styles.confirmedTextWrap}>
                <Text style={styles.confirmedTitle}>Order Confirmed</Text>
                <Text style={styles.confirmedSub}>
                  {order.verifiedAt
                    ? `Verified on ${formatOrderDate(order.verifiedAt)}. `
                    : order.paidAt
                      ? `Paid on ${formatOrderDate(order.paidAt)}. `
                      : ''}
                  {order.paymentGateway === 'razorpay'
                    ? `Online payment (${order.razorpayPaymentId || 'Razorpay'}) received.`
                    : order.paymentMethod
                      ? `Paid via ${order.paymentMethod}.`
                      : 'Thank you for shopping with YesITryMe!'}
                </Text>
              </View>
            </Card>
          ) : null}

          {/* Payment Submitted / Under Review Card */}
          {order.status === 'payment_submitted' ? (
            <Card style={styles.underReviewCard}>
              <View style={styles.reviewHeader}>
                <Clock size={20} color={colors.info.solid} strokeWidth={2.2} />
                <Text style={styles.reviewTitle}>Payment Under Verification</Text>
              </View>
              <Text style={styles.reviewDesc}>
                We received your payment proof. Our team will verify and confirm
                your order shortly.
              </Text>

              <View style={styles.reviewMetaBox}>
                {order.paymentMethod ? (
                  <View style={styles.reviewMetaRow}>
                    <Text style={styles.reviewMetaLabel}>Method</Text>
                    <Text style={styles.reviewMetaValue}>
                      {order.paymentMethod}
                    </Text>
                  </View>
                ) : null}
                {order.transactionId ? (
                  <View style={styles.reviewMetaRow}>
                    <Text style={styles.reviewMetaLabel}>Transaction ID</Text>
                    <Text style={styles.reviewMetaValue}>
                      {order.transactionId}
                    </Text>
                  </View>
                ) : null}
                {order.payerNotes ? (
                  <View style={styles.reviewMetaRow}>
                    <Text style={styles.reviewMetaLabel}>Notes</Text>
                    <Text style={styles.reviewMetaValue}>{order.payerNotes}</Text>
                  </View>
                ) : null}
              </View>

              {order.paymentProofUrl ? (
                <View style={styles.submittedProofWrap}>
                  <Text style={styles.submittedProofLabel}>
                    Uploaded Screenshot
                  </Text>
                  <Image
                    source={{ uri: order.paymentProofUrl }}
                    style={styles.submittedProofImage}
                    contentFit="cover"
                    transition={200}
                  />
                </View>
              ) : null}
            </Card>
          ) : null}

          {/* Notice from Razorpay attempt */}
          {razorpayNotice ? (
            <View
              style={[
                styles.noticeBanner,
                razorpayNotice.tone === 'success' && styles.noticeSuccess,
                razorpayNotice.tone === 'warning' && styles.noticeWarning,
                razorpayNotice.tone === 'danger' && styles.noticeDanger,
                razorpayNotice.tone === 'info' && styles.noticeInfo,
              ]}
              accessibilityRole="alert"
            >
              <AlertCircle
                size={17}
                color={
                  razorpayNotice.tone === 'success'
                    ? colors.success.solid
                    : razorpayNotice.tone === 'warning'
                      ? colors.warning.solid
                      : razorpayNotice.tone === 'danger'
                        ? colors.danger.solid
                        : colors.info.solid
                }
                strokeWidth={2.2}
              />
              <Text
                style={[
                  styles.noticeText,
                  razorpayNotice.tone === 'success' && {
                    color: colors.success.text,
                  },
                  razorpayNotice.tone === 'warning' && {
                    color: colors.warning.text,
                  },
                  razorpayNotice.tone === 'danger' && {
                    color: colors.danger.text,
                  },
                  razorpayNotice.tone === 'info' && {
                    color: colors.info.text,
                  },
                ]}
              >
                {razorpayNotice.message}
              </Text>
            </View>
          ) : null}

          {/* PAYMENT SECTION */}
          {showPaymentSection ? (
            <View style={styles.paymentSection}>
              {/* Amount Hero Card */}
              <Card variant="accent" style={styles.payAmountCard}>
                <Text style={styles.payAmountEyebrow}>Amount Payable</Text>
                <Text style={styles.payAmountValue}>
                  {formatMoney(order.amountPayable)}
                </Text>
                <Text style={styles.payAmountSub}>
                  No hidden GST · Pay using any option below
                </Text>
              </Card>

              {/* Option A: Online Payment (Razorpay) */}
              {razorpayEnabled ? (
                <Card style={styles.payCard}>
                  <View style={styles.payCardHeader}>
                    <View style={styles.payIconWrapBrand}>
                      <CreditCard
                        size={18}
                        color={colors.brand.solid}
                        strokeWidth={2.2}
                      />
                    </View>
                    <View style={styles.payCardHeaderText}>
                      <Text style={styles.payCardTitle}>
                        Instant Online Checkout
                      </Text>
                      <Text style={styles.payCardSub}>
                        UPI, Cards, NetBanking & Wallets via Razorpay
                      </Text>
                    </View>
                    <Badge label="Instant" tone="success" />
                  </View>

                  <Button
                    title={
                      razorpayBusy
                        ? getStageMessage(razorpayStage)
                        : `Pay Online (${formatMoney(order.amountPayable)})`
                    }
                    variant="primary"
                    fullWidth
                    loading={razorpayBusy}
                    disabled={razorpayBusy || proofMutation.isPending || isOffline}
                    onPress={() => void handleRazorpayPay()}
                    leftIcon={
                      !razorpayBusy ? (
                        <ShieldCheck
                          size={17}
                          color={colors.white}
                          strokeWidth={2.2}
                        />
                      ) : undefined
                    }
                  />
                </Card>
              ) : null}

              {/* Option B: UPI QR Code */}
              {order.upiPayUri ? (
                <Card style={styles.payCard}>
                  <View style={styles.payCardHeader}>
                    <View style={styles.payIconWrapBlue}>
                      <Smartphone
                        size={18}
                        color={colors.info.solid}
                        strokeWidth={2.2}
                      />
                    </View>
                    <View style={styles.payCardHeaderText}>
                      <Text style={styles.payCardTitle}>Pay via UPI QR Code</Text>
                      <Text style={styles.payCardSub}>
                        Scan with PhonePe, Google Pay, Paytm, or any UPI app
                      </Text>
                    </View>
                  </View>

                  <View style={styles.qrFrameWrap}>
                    <View style={styles.qrFrame}>
                      <QRCode
                        value={order.upiPayUri}
                        size={180}
                        color={colors.slate[900]}
                        backgroundColor={colors.white}
                      />
                    </View>
                    <Text style={styles.qrAmount}>
                      {formatMoney(order.amountPayable)}
                    </Text>
                    <Text style={styles.qrOrderRef}>
                      Ref: {order.orderNumber}
                    </Text>
                  </View>

                  <View style={styles.qrActionsRow}>
                    <Button
                      title="Open UPI App"
                      variant="outline"
                      onPress={() => void handleOpenUpiApp()}
                      leftIcon={
                        <ExternalLink
                          size={15}
                          color={colors.brand.solid}
                          strokeWidth={2.2}
                        />
                      }
                      style={styles.qrActionBtn}
                    />
                    <Button
                      title={copiedOrderNum ? 'Copied!' : 'Copy Order #'}
                      variant="secondary"
                      onPress={() => void handleCopyOrderNumber()}
                      leftIcon={
                        copiedOrderNum ? (
                          <Check
                            size={15}
                            color={colors.success.text}
                            strokeWidth={2.4}
                          />
                        ) : (
                          <Copy
                            size={15}
                            color={colors.slate[700]}
                            strokeWidth={2.2}
                          />
                        )
                      }
                      style={styles.qrActionBtn}
                    />
                  </View>

                  <Text style={styles.qrHint}>
                    After completing the transfer, submit your transaction ID
                    and screenshot below for verification.
                  </Text>
                </Card>
              ) : null}

              {/* Option C: Manual Payment Proof Form */}
              <Card style={styles.payCard}>
                <View style={styles.payCardHeader}>
                  <View style={styles.payIconWrapAmber}>
                    <Upload
                      size={18}
                      color={colors.pending.solid}
                      strokeWidth={2.2}
                    />
                  </View>
                  <View style={styles.payCardHeaderText}>
                    <Text style={styles.payCardTitle}>
                      Submit Payment Screenshot
                    </Text>
                    <Text style={styles.payCardSub}>
                      Already paid via UPI or Bank? Upload proof here
                    </Text>
                  </View>
                </View>

                {proofError ? (
                  <View style={styles.proofErrorBox} accessibilityRole="alert">
                    <AlertCircle
                      size={16}
                      color={colors.danger.solid}
                      strokeWidth={2.2}
                    />
                    <Text style={styles.proofErrorText}>{proofError}</Text>
                  </View>
                ) : null}

                {/* Payment Method Chips */}
                <View style={styles.methodSection}>
                  <Text style={styles.fieldLabel}>Payment Method *</Text>
                  <View style={styles.methodsGrid}>
                    {PAYMENT_METHODS.map((method) => {
                      const active = paymentMethod === method;
                      return (
                        <Pressable
                          key={method}
                          onPress={() => {
                            void tapLight();
                            setPaymentMethod(method);
                          }}
                          style={[
                            styles.methodChip,
                            active && styles.methodChipActive,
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
                  placeholder="e.g. 432198765432"
                  autoCapitalize="characters"
                  value={transactionId}
                  onChangeText={(text) => {
                    setTransactionId(text);
                    if (proofError) setProofError(null);
                  }}
                />

                <Input
                  label="Notes (Optional)"
                  placeholder="Payer name or bank reference note"
                  value={payerNotes}
                  onChangeText={setPayerNotes}
                />

                {/* Screenshot Picker */}
                <View style={styles.proofPickerSection}>
                  <Text style={styles.fieldLabel}>Payment Screenshot *</Text>

                  {proofFile ? (
                    <View style={styles.proofPreviewWrap}>
                      <Image
                        source={{ uri: proofFile.uri }}
                        style={styles.proofPreviewImg}
                        contentFit="cover"
                        transition={150}
                      />
                      <View style={styles.proofPreviewActions}>
                        <Button
                          title="Change"
                          variant="secondary"
                          size="sm"
                          onPress={() => void handlePickProof('library')}
                          style={styles.flexBtn}
                        />
                        <Button
                          title="Remove"
                          variant="ghost"
                          size="sm"
                          onPress={() => setProofFile(null)}
                          leftIcon={
                            <Trash2
                              size={14}
                              color={colors.danger.solid}
                              strokeWidth={2}
                            />
                          }
                        />
                      </View>
                    </View>
                  ) : (
                    <View style={styles.pickerButtonsRow}>
                      <Pressable
                        onPress={() => void handlePickProof('library')}
                        style={({ pressed }) => [
                          styles.pickerBox,
                          pressed && styles.pickerBoxPressed,
                        ]}
                      >
                        <ImageIcon
                          size={22}
                          color={colors.brand.solid}
                          strokeWidth={2}
                        />
                        <Text style={styles.pickerTitle}>Choose from Gallery</Text>
                        <Text style={styles.pickerSub}>Auto-compressed JPEG</Text>
                      </Pressable>

                      <Pressable
                        onPress={() => void handlePickProof('camera')}
                        style={({ pressed }) => [
                          styles.pickerBox,
                          pressed && styles.pickerBoxPressed,
                        ]}
                      >
                        <Camera
                          size={22}
                          color={colors.slate[700]}
                          strokeWidth={2}
                        />
                        <Text style={styles.pickerTitle}>Take Photo</Text>
                        <Text style={styles.pickerSub}>Use camera</Text>
                      </Pressable>
                    </View>
                  )}
                </View>

                <Button
                  title={
                    proofMutation.isPending
                      ? 'Submitting Proof...'
                      : 'Submit Payment Proof'
                  }
                  variant="primary"
                  fullWidth
                  loading={proofMutation.isPending}
                  disabled={
                    proofMutation.isPending || razorpayBusy || isOffline
                  }
                  onPress={handleSubmitProof}
                  leftIcon={
                    !proofMutation.isPending ? (
                      <Upload size={16} color={colors.white} strokeWidth={2.2} />
                    ) : undefined
                  }
                />
              </Card>
            </View>
          ) : null}

          {/* Itemized Bill Card */}
          <Card style={styles.billCard}>
            <Text style={styles.sectionTitle}>Itemized Bill</Text>

            <View style={styles.billItemsList}>
              {order.items.map((item, idx) => (
                <View
                  key={`${item.productId}-${item.packageName}-${idx}`}
                  style={[
                    styles.billItemRow,
                    idx < order.items.length - 1 && styles.billItemDivider,
                  ]}
                >
                  <View style={styles.billItemInfo}>
                    <Text style={styles.billItemTitle}>{item.title}</Text>
                    <Text style={styles.billItemMeta}>
                      {item.packageName} · {formatMoney(item.unitPrice)} ×{' '}
                      {item.quantity}
                    </Text>
                  </View>
                  <Text style={styles.billItemTotal}>
                    {formatMoney(item.lineSubtotal)}
                  </Text>
                </View>
              ))}
            </View>

            <View style={styles.billDivider} />

            <View style={styles.billTotals}>
              <View style={styles.billTotalRow}>
                <Text style={styles.billLabel}>Product Subtotal</Text>
                <Text style={styles.billValue}>
                  {formatMoney(order.productSubtotal)}
                </Text>
              </View>

              <View style={styles.billTotalRow}>
                <View style={styles.billDeliveryLabel}>
                  <Truck size={14} color={colors.slate[500]} strokeWidth={2} />
                  <Text style={styles.billLabel}>Flat Delivery Charge</Text>
                </View>
                <Text
                  style={[
                    styles.billValue,
                    order.deliveryTotal === 0 && styles.greenText,
                  ]}
                >
                  {order.deliveryTotal === 0
                    ? 'FREE'
                    : formatMoney(order.deliveryTotal)}
                </Text>
              </View>

              {order.coinDiscountRupees > 0 ? (
                <View style={styles.billTotalRow}>
                  <View style={styles.billDeliveryLabel}>
                    <Coins size={14} color={colors.success.text} strokeWidth={2} />
                    <Text style={[styles.billLabel, styles.greenText]}>
                      Coins Discount ({formatAmount(order.coinsApplied)} coins)
                    </Text>
                  </View>
                  <Text style={[styles.billValue, styles.greenText]}>
                    −{formatMoney(order.coinDiscountRupees)}
                  </Text>
                </View>
              ) : null}

              <View style={styles.billDivider} />

              <View style={styles.billTotalRow}>
                <Text style={styles.grandTotalLabel}>Total Payable</Text>
                <Text style={styles.grandTotalValue}>
                  {formatMoney(order.amountPayable)}
                </Text>
              </View>
            </View>

            <Text style={styles.billFooterNote}>
              Server-verified totals · No hidden GST
            </Text>
          </Card>

          {/* Shipping Address Card */}
          <Card style={styles.shippingCard}>
            <View style={styles.shippingHeader}>
              <MapPin size={17} color={colors.brand.solid} strokeWidth={2.2} />
              <Text style={styles.sectionTitle}>Delivery Address</Text>
            </View>

            <View style={styles.shippingBody}>
              <Text style={styles.shippingName}>{order.shipping.fullName}</Text>
              <Text style={styles.shippingAddress}>{order.shipping.address}</Text>
              <Text style={styles.shippingMeta}>
                Pincode: {order.shipping.pincode} · Mobile:{' '}
                {order.shipping.mobile}
              </Text>
            </View>
          </Card>

          {/* Admin Notes if present */}
          {order.adminNotes ? (
            <Card variant="inset" style={styles.adminNoteCard}>
              <Text style={styles.adminNoteTitle}>Note from YesITryMe</Text>
              <Text style={styles.adminNoteText}>{order.adminNotes}</Text>
            </Card>
          ) : null}

          <Button
            title="Continue Shopping"
            variant="secondary"
            fullWidth
            onPress={() => router.replace('/(tabs)/shop')}
          />
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.slate[50],
  },
  authGateWrap: {
    padding: spacing.lg,
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  headerCard: {
    gap: spacing.sm,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerLeft: {
    flex: 1,
  },
  orderNumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  orderNumText: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  copyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: colors.slate[100],
    borderWidth: 1,
    borderColor: colors.border,
  },
  copyChipText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.slate[700],
  },
  copyChipSuccess: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.success.text,
  },
  orderDateText: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: 4,
  },
  trackerCard: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  trackerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  trackerStep: {
    alignItems: 'center',
    width: 86,
    gap: 6,
  },
  trackerCircle: {
    width: 26,
    height: 26,
    borderRadius: radius.full,
    backgroundColor: colors.slate[200],
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackerCircleActive: {
    backgroundColor: colors.brand.solid,
  },
  trackerCircleSuccess: {
    backgroundColor: colors.success.solid,
  },
  trackerIndex: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.slate[600],
  },
  trackerLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.text.muted,
    textAlign: 'center',
  },
  trackerLabelActive: {
    fontFamily: fonts.semiBold,
    color: colors.text.primary,
  },
  trackerLine: {
    flex: 1,
    height: 2,
    backgroundColor: colors.slate[200],
    marginTop: 12,
  },
  trackerLineActive: {
    backgroundColor: colors.brand.solid,
  },
  trackerLineSuccess: {
    backgroundColor: colors.success.solid,
  },
  terminalStatusBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    backgroundColor: colors.danger.bg,
    borderWidth: 1,
    borderColor: colors.danger.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  terminalIconWrap: {
    marginTop: 1,
  },
  terminalTextWrap: {
    flex: 1,
  },
  terminalTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.danger.text,
  },
  terminalSub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.danger.text,
    marginTop: 2,
  },
  pendingBannerCard: {
    backgroundColor: colors.info.bg,
    borderColor: colors.info.border,
    gap: spacing.md,
  },
  pendingBannerTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  pendingIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingTextWrap: {
    flex: 1,
  },
  pendingTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.info.text,
  },
  pendingDesc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.info.text,
    marginTop: 2,
  },
  confirmedCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    backgroundColor: colors.success.bg,
    borderColor: colors.success.border,
  },
  confirmedTextWrap: {
    flex: 1,
  },
  confirmedTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.success.text,
  },
  confirmedSub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.success.text,
    marginTop: 2,
  },
  underReviewCard: {
    backgroundColor: colors.info.bg,
    borderColor: colors.info.border,
    gap: spacing.md,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  reviewTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.info.text,
  },
  reviewDesc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.info.text,
  },
  reviewMetaBox: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs + 2,
  },
  reviewMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  reviewMetaLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text.muted,
  },
  reviewMetaValue: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.text.primary,
    flexShrink: 1,
    textAlign: 'right',
  },
  submittedProofWrap: {
    gap: spacing.xs + 2,
  },
  submittedProofLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.info.text,
  },
  submittedProofImage: {
    width: '100%',
    height: 190,
    borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  noticeSuccess: {
    backgroundColor: colors.success.bg,
    borderColor: colors.success.border,
  },
  noticeWarning: {
    backgroundColor: colors.warning.bg,
    borderColor: colors.warning.border,
  },
  noticeDanger: {
    backgroundColor: colors.danger.bg,
    borderColor: colors.danger.border,
  },
  noticeInfo: {
    backgroundColor: colors.info.bg,
    borderColor: colors.info.border,
  },
  noticeText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  paymentSection: {
    gap: spacing.md,
  },
  payAmountCard: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: 2,
  },
  payAmountEyebrow: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.brand.softText,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  payAmountValue: {
    fontFamily: fonts.bold,
    fontSize: 32,
    lineHeight: 38,
    color: colors.brand.solid,
    fontVariant: ['tabular-nums'],
  },
  payAmountSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text.secondary,
  },
  payCard: {
    gap: spacing.md,
  },
  payCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  payIconWrapBrand: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payIconWrapBlue: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.info.bg,
    borderWidth: 1,
    borderColor: colors.info.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payIconWrapAmber: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.pending.bg,
    borderWidth: 1,
    borderColor: colors.pending.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payCardHeaderText: {
    flex: 1,
  },
  payCardTitle: {
    ...typography.subheading,
    color: colors.text.primary,
  },
  payCardSub: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: 1,
  },
  qrFrameWrap: {
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingVertical: spacing.sm,
  },
  qrFrame: {
    padding: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  qrAmount: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text.primary,
    marginTop: spacing.xs,
    fontVariant: ['tabular-nums'],
  },
  qrOrderRef: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text.muted,
    fontVariant: ['tabular-nums'],
  },
  qrActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  qrActionBtn: {
    flex: 1,
  },
  qrHint: {
    ...typography.caption,
    textAlign: 'center',
    color: colors.text.muted,
  },
  proofErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.danger.bg,
    borderWidth: 1,
    borderColor: colors.danger.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  proofErrorText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.danger.text,
    flex: 1,
  },
  methodSection: {
    gap: spacing.xs + 2,
  },
  fieldLabel: {
    ...typography.label,
    color: colors.slate[700],
  },
  methodsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  methodChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.slate[50],
    borderWidth: 1,
    borderColor: colors.border,
  },
  methodChipActive: {
    backgroundColor: colors.brand.solid,
    borderColor: colors.brand.solid,
  },
  methodChipText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.slate[700],
  },
  methodChipTextActive: {
    fontFamily: fonts.semiBold,
    color: colors.white,
  },
  proofPickerSection: {
    gap: spacing.sm,
  },
  pickerButtonsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  pickerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.slate[50],
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
  },
  pickerBoxPressed: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.accent,
  },
  pickerTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text.primary,
    textAlign: 'center',
  },
  pickerSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.text.muted,
    textAlign: 'center',
  },
  proofPreviewWrap: {
    gap: spacing.sm,
  },
  proofPreviewImg: {
    width: '100%',
    height: 190,
    borderRadius: radius.md,
    backgroundColor: colors.slate[100],
  },
  proofPreviewActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
  billCard: {
    gap: spacing.md,
  },
  sectionTitle: {
    ...typography.subheading,
    color: colors.text.primary,
  },
  billItemsList: {
    gap: spacing.sm,
  },
  billItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  billItemDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingBottom: spacing.sm + 2,
  },
  billItemInfo: {
    flex: 1,
  },
  billItemTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
  },
  billItemMeta: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  billItemTotal: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  billDivider: {
    height: 1,
    backgroundColor: colors.border,
  },
  billTotals: {
    gap: spacing.sm + 2,
  },
  billTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  billDeliveryLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  billLabel: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.text.secondary,
  },
  billValue: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  greenText: {
    color: colors.success.text,
  },
  grandTotalLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text.primary,
  },
  grandTotalValue: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  billFooterNote: {
    ...typography.caption,
    textAlign: 'center',
    color: colors.text.muted,
  },
  shippingCard: {
    gap: spacing.sm + 2,
  },
  shippingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  shippingBody: {
    gap: 4,
  },
  shippingName: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.text.primary,
  },
  shippingAddress: {
    ...typography.body,
    color: colors.text.secondary,
  },
  shippingMeta: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  adminNoteCard: {
    gap: 4,
  },
  adminNoteTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text.primary,
  },
  adminNoteText: {
    ...typography.body,
    fontSize: 13,
    color: colors.text.secondary,
  },
});
