import { useEffect } from 'react';

import { API_PATHS } from '@/config/api';
import {
  apiClient,
  SKIP_AUTH_REDIRECT_HEADER,
} from '@/services/apiClient';
import { useAuthStore } from '@/store/useAuthStore';
import {
  getCartOwnerKey,
  useCartStore,
} from '@/store/useCartStore';
import type { StatusTone } from '@/theme/tokens';
import {
  appendImageToFormData,
  type CompressedImage,
} from '@/utils/imageUpload';

export const COINS_PER_RUPEE = 100;
export const MAX_COIN_DISCOUNT_RATIO = 0.2;
export const DEFAULT_FLAT_DELIVERY_CHARGE = 75;

export const PAYMENT_METHODS = [
  'UPI',
  'PhonePe',
  'Google Pay',
  'Paytm',
  'Bank Transfer',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface ShopCategory {
  _id: string;
  name: string;
  description?: string;
  icon?: string;
  displayOrder?: number;
}

export interface ProductPricingOption {
  _id?: string;
  packageName: string;
  price: number;
  currency?: string;
  features?: string[];
  isPopular?: boolean;
}

export interface ProductImage {
  _id?: string;
  url: string;
  publicId?: string;
  isPrimary?: boolean;
}

export type PopulatedCategory =
  | { _id: string; name: string }
  | string
  | null
  | undefined;

export interface ShopProduct {
  _id: string;
  title: string;
  description: string;
  category: PopulatedCategory;
  pricing: ProductPricingOption[];
  images: ProductImage[];
  primaryImage?: string | null;
  status?: 'active' | 'inactive' | 'draft';
  featured?: boolean;
  deliveryCharge?: number;
  distributionEnabled?: boolean;
  distributionPercent?: number;
  tags?: string[];
  specifications?: Record<string, string> | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductsPagination {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  itemsPerPage?: number;
}

export interface ProductsListResponse {
  success: boolean;
  data: ShopProduct[];
  pagination: ProductsPagination;
}

export interface PublicProductsParams {
  page?: number;
  limit?: number;
  category?: string;
  search?: string;
  sortBy?: 'createdAt' | 'title';
  sortOrder?: 'asc' | 'desc';
  featured?: boolean;
}

export interface ShopConfig {
  flatDeliveryCharge: number;
}

export interface CoinBalanceData {
  balance: number;
  totalEarned?: number;
  totalWithdrawn?: number;
  activeIncome?: number;
}

export interface ProductOrderItem {
  productId: string;
  title: string;
  packageName: string;
  unitPrice: number;
  quantity: number;
  lineSubtotal: number;
  deliveryChargePerUnit?: number;
  lineDeliveryTotal?: number;
}

export interface ProductOrderShipping {
  fullName: string;
  mobile: string;
  pincode: string;
  address: string;
}

export type ProductOrderStatus =
  | 'awaiting_payment'
  | 'payment_submitted'
  | 'confirmed'
  | 'cancelled'
  | 'rejected';

export interface ProductOrder {
  _id: string;
  orderNumber: string;
  userId: string;
  items: ProductOrderItem[];
  shipping: ProductOrderShipping;
  productSubtotal: number;
  deliveryTotal: number;
  maxCoinDiscountRupees: number;
  coinDiscountRupees: number;
  coinsApplied: number;
  amountPayable: number;
  upiPayUri?: string | null;
  status: ProductOrderStatus;
  coinsDeducted?: boolean;
  paymentMethod?: string;
  transactionId?: string;
  payerNotes?: string;
  paymentProofUrl?: string;
  verifiedAt?: string;
  adminNotes?: string;
  rejectionReason?: string;
  paymentGateway?: 'manual' | 'razorpay';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  paidAt?: string;
  coinDeductionFailed?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateOrderPayload {
  items: {
    productId: string;
    packageName: string;
    quantity: number;
  }[];
  shipping: ProductOrderShipping;
  coinDiscountRupees: number;
}

export interface SubmitPaymentProofPayload {
  orderId: string;
  paymentMethod: PaymentMethod;
  transactionId: string;
  payerNotes?: string;
  file: CompressedImage;
}

export interface OrderPreviewResult {
  subtotal: number;
  deliveryTotal: number;
  maxCoinDiscountRupees: number;
  maxUsableRupeesFromWallet: number;
  maxApplicableRupees: number;
  coinDiscountRupees: number;
  coinsApplied: number;
  estimatedPayable: number;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function getProductPrimaryImage(product?: ShopProduct | null): string | null {
  if (!product) return null;
  if (typeof product.primaryImage === 'string' && product.primaryImage.trim()) {
    return product.primaryImage.trim();
  }
  const images = Array.isArray(product.images) ? product.images : [];
  const primary = images.find((img) => img.isPrimary && img.url);
  if (primary?.url) return primary.url;
  const first = images.find((img) => typeof img.url === 'string' && img.url.trim());
  return first?.url ?? null;
}

export function getProductImages(product?: ShopProduct | null): string[] {
  if (!product) return [];
  const images = Array.isArray(product.images) ? product.images : [];
  const valid = images
    .filter((img) => typeof img?.url === 'string' && img.url.trim().length > 0)
    .sort((a, b) => Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)))
    .map((img) => img.url.trim());
  if (valid.length > 0) {
    return valid;
  }
  const fallback = getProductPrimaryImage(product);
  return fallback ? [fallback] : [];
}

export function getLowestPricingOption(
  pricing?: ProductPricingOption[] | null,
): ProductPricingOption | null {
  if (!Array.isArray(pricing) || pricing.length === 0) return null;
  return pricing.reduce((lowest, current) =>
    Number(current.price) < Number(lowest.price) ? current : lowest,
  );
}

export function getDefaultPricingOption(
  pricing?: ProductPricingOption[] | null,
): ProductPricingOption | null {
  if (!Array.isArray(pricing) || pricing.length === 0) return null;
  const popular = pricing.find((option) => option.isPopular);
  return popular ?? getLowestPricingOption(pricing);
}

export function getCategoryName(category?: PopulatedCategory): string {
  if (!category) return 'General';
  if (typeof category === 'string') return category;
  return category.name?.trim() || 'General';
}

export function formatOrderDate(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function getOrderStatusMeta(status?: string | null): {
  label: string;
  tone: StatusTone;
} {
  switch (status) {
    case 'awaiting_payment':
      return { label: 'Awaiting Payment', tone: 'pending' };
    case 'payment_submitted':
      return { label: 'Verifying Payment', tone: 'info' };
    case 'confirmed':
      return { label: 'Confirmed', tone: 'success' };
    case 'rejected':
      return { label: 'Payment Rejected', tone: 'danger' };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'neutral' };
    default:
      return { label: 'Processing', tone: 'neutral' };
  }
}

/**
 * Client-side preview only. The server recomputes every price, delivery charge,
 * spendable coin balance, and final payable total on order creation.
 */
export function computeOrderPreview(params: {
  subtotal: number;
  flatDeliveryCharge: number;
  coinBalance: number;
  requestedCoinRupees: number;
}): OrderPreviewResult {
  const subtotal = Math.max(0, roundMoney(params.subtotal));
  const deliveryTotal = subtotal > 0 ? Math.max(0, roundMoney(params.flatDeliveryCharge)) : 0;
  const maxCoinDiscountRupees = roundMoney(subtotal * MAX_COIN_DISCOUNT_RATIO);
  const safeBalance = Math.max(0, Math.floor(Number(params.coinBalance) || 0));
  const maxUsableRupeesFromWallet = roundMoney(safeBalance / COINS_PER_RUPEE);
  const maxApplicableRupees = roundMoney(
    Math.min(maxCoinDiscountRupees, maxUsableRupeesFromWallet),
  );

  const rawRequested = Number.isFinite(params.requestedCoinRupees)
    ? params.requestedCoinRupees
    : 0;
  const clampedRupees = Math.max(0, Math.min(roundMoney(rawRequested), maxApplicableRupees));
  const coinsApplied = Math.round(clampedRupees * COINS_PER_RUPEE);
  const coinDiscountRupees = roundMoney(coinsApplied / COINS_PER_RUPEE);
  const estimatedPayable = Math.max(
    0,
    roundMoney(subtotal + deliveryTotal - coinDiscountRupees),
  );

  return {
    subtotal,
    deliveryTotal,
    maxCoinDiscountRupees,
    maxUsableRupeesFromWallet,
    maxApplicableRupees,
    coinDiscountRupees,
    coinsApplied,
    estimatedPayable,
  };
}

/**
 * Keeps the persisted cart bucket aligned with the current auth session.
 * When a guest signs in, their active guest items move into their user cart once
 * and the guest bucket is cleared. Signing out never leaks user items to guest.
 */
export function syncCartOwner(userId?: string | null): void {
  const store = useCartStore.getState();
  const nextOwner = getCartOwnerKey(userId);
  if (store.ownerKey === nextOwner) {
    return;
  }

  const prevOwner = store.ownerKey;
  const guestItems =
    prevOwner === 'guest' ? store.cartsByOwner.guest ?? [] : [];

  store.setOwner(nextOwner);

  if (
    prevOwner === 'guest' &&
    nextOwner.startsWith('user:') &&
    guestItems.length > 0
  ) {
    const nextStore = useCartStore.getState();
    for (const entry of guestItems) {
      nextStore.addItem(
        {
          productId: entry.productId,
          title: entry.title,
          imageUrl: entry.imageUrl,
          packageName: entry.packageName,
          unitPrice: entry.unitPrice,
          deliveryChargePerUnit: entry.deliveryChargePerUnit,
        },
        entry.quantity,
      );
    }
    useCartStore.setState((state) => ({
      cartsByOwner: {
        ...state.cartsByOwner,
        guest: [],
      },
    }));
  }
}

export function useSyncCartOwner(): void {
  const userId = useAuthStore((state) => state.user?.userId);
  const isHydrated = useAuthStore((state) => state.isHydrated);

  useEffect(() => {
    if (!isHydrated) return;
    syncCartOwner(userId);
  }, [isHydrated, userId]);
}

export async function fetchActiveCategories(): Promise<ShopCategory[]> {
  const res = await apiClient.get<{
    success?: boolean;
    data?: ShopCategory[];
  }>(API_PATHS.shop.categories, {
    headers: { [SKIP_AUTH_REDIRECT_HEADER]: 'true' },
  });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function fetchPublicProducts(
  params: PublicProductsParams = {},
): Promise<ProductsListResponse> {
  const query: Record<string, string | number> = {
    page: params.page ?? 1,
    limit: params.limit ?? 12,
  };
  if (params.category?.trim()) query.category = params.category.trim();
  if (params.search?.trim()) query.search = params.search.trim();
  if (params.sortBy) query.sortBy = params.sortBy;
  if (params.sortOrder) query.sortOrder = params.sortOrder;
  if (params.featured === true) query.featured = 'true';

  const res = await apiClient.get<ProductsListResponse>(API_PATHS.shop.products, {
    params: query,
    headers: { [SKIP_AUTH_REDIRECT_HEADER]: 'true' },
  });

  const data = Array.isArray(res.data?.data) ? res.data.data : [];
  const pagination = res.data?.pagination ?? {
    currentPage: params.page ?? 1,
    totalPages: 1,
    totalItems: data.length,
  };

  return {
    success: Boolean(res.data?.success ?? true),
    data,
    pagination,
  };
}

export async function fetchProductById(id: string): Promise<ShopProduct> {
  const res = await apiClient.get<{
    success?: boolean;
    data?: ShopProduct;
    message?: string;
  }>(API_PATHS.shop.productById(id), {
    headers: { [SKIP_AUTH_REDIRECT_HEADER]: 'true' },
  });

  if (!res.data?.data) {
    throw new Error(res.data?.message || 'Product not found');
  }
  return res.data.data;
}

export async function fetchShopConfig(): Promise<ShopConfig> {
  const res = await apiClient.get<{
    success?: boolean;
    config?: Partial<ShopConfig>;
  }>(API_PATHS.shop.config, {
    headers: { [SKIP_AUTH_REDIRECT_HEADER]: 'true' },
  });

  const raw = Number(res.data?.config?.flatDeliveryCharge);
  return {
    flatDeliveryCharge:
      Number.isFinite(raw) && raw >= 0 ? roundMoney(raw) : DEFAULT_FLAT_DELIVERY_CHARGE,
  };
}

export async function fetchCoinBalance(): Promise<CoinBalanceData> {
  const res = await apiClient.get<{
    success?: boolean;
    data?: Partial<CoinBalanceData>;
  }>(API_PATHS.coins.balance);

  const balance = Number(res.data?.data?.balance);
  return {
    balance: Number.isFinite(balance) && balance > 0 ? Math.floor(balance) : 0,
    totalEarned: Number(res.data?.data?.totalEarned) || 0,
    totalWithdrawn: Number(res.data?.data?.totalWithdrawn) || 0,
    activeIncome: Number(res.data?.data?.activeIncome) || 0,
  };
}

export async function createProductOrder(
  payload: CreateOrderPayload,
): Promise<ProductOrder> {
  const res = await apiClient.post<{
    success?: boolean;
    data?: ProductOrder;
    message?: string;
  }>(API_PATHS.shop.createOrder, payload);

  if (!res.data?.data?._id) {
    throw new Error(res.data?.message || 'Failed to place order. Please try again.');
  }
  return res.data.data;
}

export async function submitProductOrderPaymentProof(
  payload: SubmitPaymentProofPayload,
): Promise<ProductOrder> {
  const formData = new FormData();
  formData.append('paymentMethod', payload.paymentMethod);
  formData.append('transactionId', payload.transactionId.trim());
  if (payload.payerNotes?.trim()) {
    formData.append('payerNotes', payload.payerNotes.trim());
  }
  await appendImageToFormData(formData, 'paymentProof', payload.file);

  const res = await apiClient.post<{
    success?: boolean;
    data?: ProductOrder;
    message?: string;
  }>(API_PATHS.shop.paymentProof(payload.orderId), formData, {
    timeout: 45000,
  });

  if (!res.data?.data) {
    throw new Error(res.data?.message || 'Failed to submit payment proof.');
  }
  return res.data.data;
}

export async function fetchMyProductOrders(): Promise<ProductOrder[]> {
  const res = await apiClient.get<{
    success?: boolean;
    data?: ProductOrder[];
  }>(API_PATHS.shop.myOrders);

  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function fetchProductOrderById(id: string): Promise<ProductOrder> {
  const res = await apiClient.get<{
    success?: boolean;
    data?: ProductOrder;
    message?: string;
  }>(API_PATHS.shop.orderById(id));

  if (!res.data?.data) {
    throw new Error(res.data?.message || 'Order not found');
  }
  return res.data.data;
}
