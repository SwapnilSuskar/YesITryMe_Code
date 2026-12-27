import { NativeModules, Platform } from 'react-native';
import { API_PATHS } from '../config/api';
import { useAuthStore } from '../store/useAuthStore';
import {
  usePendingPaymentStore,
  type PendingPaymentPurpose,
} from '../store/usePendingPaymentStore';
import { apiClient, extractApiError, SKIP_AUTH_REDIRECT_HEADER } from './apiClient';

/**
 * Razorpay online checkout service for mobile (v1 strictly supports wallet_topup and product_order).
 * Never statically imports `react-native-razorpay` so Expo Go, Web, and TypeScript builds work cleanly.
 */

export type RazorpayPurpose = PendingPaymentPurpose;

const ALLOWED_PURPOSES: ReadonlySet<RazorpayPurpose> = new Set<RazorpayPurpose>([
  'wallet_topup',
  'product_order',
]);

const SETTLED_STATUSES = new Set<string>([
  'fulfilled',
  'needs_review',
  'resolved',
]);
const IN_PROGRESS_STATUSES = new Set<string>(['paid', 'fulfilling']);

const BRAND_COLOR = '#CC3E00';
const CONFIG_TIMEOUT_MS = 8000;
const CREATE_ORDER_TIMEOUT_MS = 15000;
const VERIFY_TIMEOUT_MS = 25000;
const STATUS_TIMEOUT_MS = 12000;
const DISMISS_CHECK_TIMEOUT_MS = 6000;

export const RAZORPAY_STAGES = {
  CREATING: 'creating',
  CHECKOUT_OPEN: 'checkout_open',
  FAILED_ATTEMPT: 'failed_attempt',
  CHECKING: 'checking',
  VERIFYING: 'verifying',
  CONFIRMING: 'confirming',
} as const;

export type RazorpayStage =
  (typeof RAZORPAY_STAGES)[keyof typeof RAZORPAY_STAGES];

export type RazorpayErrorCode =
  | 'NATIVE_UNAVAILABLE'
  | 'DISMISSED'
  | 'FAILED'
  | 'BUSY'
  | 'ERROR';

export interface RazorpayCheckoutError {
  code: RazorpayErrorCode;
  message: string;
  orderId?: string;
  httpStatus?: number;
}

export interface RazorpayConfig {
  enabled: boolean;
  keyId: string | null;
  purposes: RazorpayPurpose[];
  topUp: {
    minInr: number;
    maxInr: number;
  };
  brandName: string;
}

export interface RazorpayOrderResponse {
  orderId: string;
  keyId: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  purpose: RazorpayPurpose;
  reused?: boolean;
}

export interface RazorpayStatusView {
  orderId: string;
  purpose: string;
  status: string;
  amount: number;
  amountInr: number;
  currency: string;
  paymentId: string | null;
  paidAt: string | null;
  fulfilledAt: string | null;
  result: unknown;
  message: string;
}

export interface RazorpayVerifyBody {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutResult {
  status: string;
  view: RazorpayStatusView | null;
  orderId: string;
}

export interface StartRazorpayCheckoutOptions {
  purpose: RazorpayPurpose;
  payload?: Record<string, unknown>;
  userId?: string;
  onStage?: (stage: RazorpayStage, info?: { orderId?: string; message?: string }) => void;
}

interface NativeRazorpayResponse {
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
}

interface NativeRazorpayModule {
  open: (options: Record<string, unknown>) => Promise<NativeRazorpayResponse>;
}

const MSG = {
  nativeUnavailable:
    'Online checkout requires the native Android/iOS build. Please use the manual UPI/QR payment option below.',
  busy: 'A payment window is already open. Please finish or close it first.',
  createFailed:
    'Could not start the online payment. Please try again or use the manual payment option.',
  dismissed: 'Payment cancelled. You have not been charged.',
  failed: 'Payment failed.',
  invalidPurpose: 'This payment type is not supported for online checkout.',
  processing:
    "We're confirming your payment. This can take a few minutes — no need to pay again. It will show on your account as soon as it is confirmed.",
};

export const DISABLED_RAZORPAY_CONFIG: RazorpayConfig = {
  enabled: false,
  keyId: null,
  purposes: [],
  topUp: { minInr: 300, maxInr: 50000 },
  brandName: 'YesITryMe',
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeError(
  code: RazorpayErrorCode,
  message: string,
  extra?: Partial<Omit<RazorpayCheckoutError, 'code' | 'message'>>
): RazorpayCheckoutError {
  return { code, message, ...extra };
}

function isAllowedPurpose(value: unknown): value is RazorpayPurpose {
  return (
    typeof value === 'string' &&
    ALLOWED_PURPOSES.has(value as RazorpayPurpose)
  );
}

function getNativeRazorpayModule(): NativeRazorpayModule | null {
  if (Platform.OS === 'web') {
    return null;
  }
  const modules = NativeModules as Record<string, unknown> | undefined;
  const candidate = modules?.RNRazorpayCheckout as
    | Partial<NativeRazorpayModule>
    | undefined;
  if (candidate && typeof candidate.open === 'function') {
    return candidate as NativeRazorpayModule;
  }
  return null;
}

export function isNativeRazorpayAvailable(): boolean {
  return getNativeRazorpayModule() !== null;
}

function normalizeConfig(raw: unknown): RazorpayConfig {
  if (!raw || typeof raw !== 'object') {
    return DISABLED_RAZORPAY_CONFIG;
  }

  const data = raw as {
    enabled?: unknown;
    keyId?: unknown;
    purposes?: unknown;
    topUp?: { minInr?: unknown; maxInr?: unknown };
    brandName?: unknown;
  };

  if (data.enabled !== true || typeof data.keyId !== 'string' || !data.keyId.trim()) {
    return DISABLED_RAZORPAY_CONFIG;
  }

  const purposes = Array.isArray(data.purposes)
    ? data.purposes.filter(isAllowedPurpose)
    : [];

  if (purposes.length === 0) {
    return DISABLED_RAZORPAY_CONFIG;
  }

  const minInr = Number(data.topUp?.minInr);
  const maxInr = Number(data.topUp?.maxInr);

  return {
    enabled: true,
    keyId: data.keyId.trim(),
    purposes,
    topUp: {
      minInr: Number.isFinite(minInr) && minInr > 0 ? minInr : 300,
      maxInr: Number.isFinite(maxInr) && maxInr > 0 ? maxInr : 50000,
    },
    brandName:
      typeof data.brandName === 'string' && data.brandName.trim()
        ? data.brandName.trim()
        : 'YesITryMe',
  };
}

function extractNativeErrorDescription(err: unknown): {
  isDismissed: boolean;
  message: string;
} {
  if (!err || typeof err !== 'object') {
    return { isDismissed: false, message: '' };
  }

  const record = err as { code?: unknown; description?: unknown; message?: unknown };
  const rawCode = Number(record.code);
  const rawDesc =
    typeof record.description === 'string'
      ? record.description.trim()
      : typeof record.message === 'string'
        ? record.message.trim()
        : '';

  // Razorpay native SDK uses code 0 or 2 for user cancellation on Android/iOS.
  const isDismissed =
    rawCode === 0 ||
    rawCode === 2 ||
    /cancel/i.test(rawDesc);

  let parsedMessage = rawDesc;
  if (rawDesc.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawDesc) as {
        error?: { description?: unknown };
        description?: unknown;
      };
      if (typeof parsed.error?.description === 'string' && parsed.error.description.trim()) {
        parsedMessage = parsed.error.description.trim();
      } else if (typeof parsed.description === 'string' && parsed.description.trim()) {
        parsedMessage = parsed.description.trim();
      }
    } catch {
      // Keep raw description if it is not JSON.
    }
  }

  return { isDismissed, message: parsedMessage };
}

export async function getRazorpayConfig(): Promise<RazorpayConfig> {
  try {
    const res = await apiClient.get<{ success?: boolean; data?: unknown }>(
      API_PATHS.razorpay.config,
      {
        headers: {
          [SKIP_AUTH_REDIRECT_HEADER]: 'true',
        },
        timeout: CONFIG_TIMEOUT_MS,
      }
    );

    if (res.data?.success === false) {
      return DISABLED_RAZORPAY_CONFIG;
    }

    return normalizeConfig(res.data?.data);
  } catch {
    return DISABLED_RAZORPAY_CONFIG;
  }
}

export async function createRazorpayOrder(
  purpose: RazorpayPurpose,
  payload: Record<string, unknown> = {}
): Promise<RazorpayOrderResponse> {
  if (!isAllowedPurpose(purpose)) {
    throw makeError('ERROR', MSG.invalidPurpose);
  }

  try {
    const res = await apiClient.post<{
      success?: boolean;
      message?: string;
      data?: RazorpayOrderResponse;
    }>(
      API_PATHS.razorpay.createOrder,
      { ...payload, purpose },
      { timeout: CREATE_ORDER_TIMEOUT_MS }
    );

    const order = res.data?.data;
    if (!res.data?.success || !order?.orderId || !order?.amount) {
      throw makeError('ERROR', res.data?.message || MSG.createFailed);
    }

    return order;
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as RazorpayCheckoutError).code === 'ERROR'
    ) {
      throw err;
    }
    const info = extractApiError(err, MSG.createFailed);
    throw makeError('ERROR', info.message, { httpStatus: info.status });
  }
}

export async function verifyRazorpayPayment(
  body: RazorpayVerifyBody
): Promise<RazorpayStatusView | null> {
  const res = await apiClient.post<{
    success?: boolean;
    data?: RazorpayStatusView | null;
  }>(API_PATHS.razorpay.verify, body, { timeout: VERIFY_TIMEOUT_MS });

  return res.data?.data ?? null;
}

export async function getRazorpayOrderStatus(
  orderId: string,
  refresh = true,
  timeoutMs = STATUS_TIMEOUT_MS
): Promise<RazorpayStatusView | null> {
  const res = await apiClient.get<{
    success?: boolean;
    data?: RazorpayStatusView | null;
  }>(API_PATHS.razorpay.status(orderId), {
    params: refresh ? { refresh: 1 } : undefined,
    timeout: timeoutMs,
  });

  return res.data?.data ?? null;
}

async function safeGetStatus(
  orderId: string,
  timeoutMs: number
): Promise<RazorpayStatusView | null> {
  try {
    return await getRazorpayOrderStatus(orderId, true, timeoutMs);
  } catch {
    return null;
  }
}

export async function pollRazorpayStatus(
  orderId: string,
  initialView?: RazorpayStatusView | null,
  maxMs = 40000,
  intervalMs = 2500
): Promise<RazorpayStatusView | null> {
  let view: RazorpayStatusView | null = initialView ?? null;
  const deadline = Date.now() + Math.max(0, maxMs);

  while (!(view && SETTLED_STATUSES.has(view.status)) && Date.now() < deadline) {
    await sleep(intervalMs);
    try {
      const next = await getRazorpayOrderStatus(orderId, true);
      if (next) {
        view = next;
      }
    } catch (err) {
      const info = extractApiError(err);
      if (info.status === 401 || info.status === 403 || info.status === 404) {
        break;
      }
    }
  }

  return view;
}

let checkoutInFlight = false;

export async function startRazorpayCheckout(
  options: StartRazorpayCheckoutOptions
): Promise<RazorpayCheckoutResult> {
  const { purpose, payload = {}, onStage } = options;

  if (!isAllowedPurpose(purpose)) {
    throw makeError('ERROR', MSG.invalidPurpose);
  }

  const nativeModule = getNativeRazorpayModule();
  if (!nativeModule) {
    throw makeError('NATIVE_UNAVAILABLE', MSG.nativeUnavailable);
  }

  if (checkoutInFlight) {
    throw makeError('BUSY', MSG.busy);
  }

  checkoutInFlight = true;

  const emitStage = (
    stage: RazorpayStage,
    info?: { orderId?: string; message?: string }
  ) => {
    try {
      onStage?.(stage, info);
    } catch {
      // UI stage callbacks must never interrupt payment recovery.
    }
  };

  const userId =
    options.userId?.trim() || useAuthStore.getState().user?.userId || '';
  const pendingStore = usePendingPaymentStore.getState();

  try {
    emitStage(RAZORPAY_STAGES.CREATING);
    const order = await createRazorpayOrder(purpose, payload);
    const orderId = order.orderId;

    const rawRef =
      typeof payload.orderId === 'string'
        ? payload.orderId
        : typeof payload.referenceId === 'string'
          ? payload.referenceId
          : undefined;

    if (userId) {
      pendingStore.setPending(userId, {
        orderId,
        purpose,
        amountInr: Math.round(order.amount / 100),
        referenceId: rawRef,
        createdAt: new Date().toISOString(),
      });
    }

    emitStage(RAZORPAY_STAGES.CHECKOUT_OPEN, { orderId });

    let paymentResponse: NativeRazorpayResponse;
    try {
      paymentResponse = await nativeModule.open({
        key: order.keyId,
        order_id: orderId,
        amount: order.amount,
        currency: order.currency || 'INR',
        name: order.name || 'YesITryMe',
        description: order.description || '',
        prefill: {
          name: order.prefill?.name || '',
          email: order.prefill?.email || '',
          contact: order.prefill?.contact || '',
        },
        notes: order.notes || {},
        theme: { color: BRAND_COLOR },
      });
    } catch (checkoutError) {
      // A UPI payment approved in another app may have succeeded even if checkout threw/dismissed.
      emitStage(RAZORPAY_STAGES.CHECKING, { orderId });
      const statusView = await safeGetStatus(orderId, DISMISS_CHECK_TIMEOUT_MS);

      if (
        statusView &&
        (SETTLED_STATUSES.has(statusView.status) ||
          IN_PROGRESS_STATUSES.has(statusView.status))
      ) {
        let finalView = statusView;
        if (!SETTLED_STATUSES.has(statusView.status)) {
          emitStage(RAZORPAY_STAGES.CONFIRMING, { orderId });
          finalView = (await pollRazorpayStatus(orderId, statusView)) || statusView;
        }
        if (userId && SETTLED_STATUSES.has(finalView.status)) {
          pendingStore.clearPending(userId, orderId);
        }
        return {
          status: finalView.status,
          view: finalView,
          orderId,
        };
      }

      // Only clear the pending recovery entry when the server CONFIRMS this order is not paid/in-progress.
      // If statusView is null (network drop/timeout), keep it persisted so reopen recovery prevents double payment.
      if (userId && statusView !== null) {
        pendingStore.clearPending(userId, orderId);
      }

      const parsed = extractNativeErrorDescription(checkoutError);
      if (statusView === null) {
        throw makeError(
          'ERROR',
          'We could not confirm your payment status due to a network issue. Please check status before trying again.',
          { orderId },
        );
      }
      if (parsed.isDismissed) {
        throw makeError('DISMISSED', MSG.dismissed, { orderId });
      }
      throw makeError('FAILED', parsed.message || MSG.failed, { orderId });
    }

    // Payment succeeded in Razorpay SDK — from here on NEVER reject.
    emitStage(RAZORPAY_STAGES.VERIFYING, { orderId });
    let view: RazorpayStatusView | null = null;
    try {
      view = await verifyRazorpayPayment({
        razorpay_order_id: paymentResponse.razorpay_order_id || orderId,
        razorpay_payment_id: paymentResponse.razorpay_payment_id || '',
        razorpay_signature: paymentResponse.razorpay_signature || '',
      });
    } catch {
      // Network/timeout/5xx/4xx: fall through to status polling so server/webhook can confirm.
      view = null;
    }

    if (!view || !SETTLED_STATUSES.has(view.status)) {
      emitStage(RAZORPAY_STAGES.CONFIRMING, { orderId });
      view = (await pollRazorpayStatus(orderId, view)) || view;
    }

    if (userId && view && SETTLED_STATUSES.has(view.status)) {
      pendingStore.clearPending(userId, orderId);
    }

    return {
      status: view?.status || 'processing',
      view: view ?? null,
      orderId,
    };
  } finally {
    checkoutInFlight = false;
  }
}

export function isPaymentSettled(status?: string | null): boolean {
  return typeof status === 'string' && SETTLED_STATUSES.has(status);
}

export function isPaymentFulfilled(
  result?: { status?: string; view?: { status?: string } | null } | null
): boolean {
  return (result?.status || result?.view?.status) === 'fulfilled';
}

export function pendingPaymentMessage(
  resultOrView?:
    | { view?: RazorpayStatusView | null; status?: string; message?: string }
    | RazorpayStatusView
    | null
): string {
  const view =
    resultOrView && 'view' in resultOrView
      ? resultOrView.view
      : (resultOrView as RazorpayStatusView | null | undefined);
  const status = view?.status;
  if (
    view?.message &&
    (status === 'needs_review' ||
      status === 'paid' ||
      status === 'fulfilling' ||
      status === 'resolved')
  ) {
    return view.message;
  }
  return MSG.processing;
}
