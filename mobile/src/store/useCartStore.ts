import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Cart storage partitioned by ownerKey ('guest' or 'user:<userId>').
 * Prices and totals are purely client-side estimates — the server recomputes everything on order creation.
 */
export const CART_STORAGE_KEY = 'yesitryme_mobile_cart_v1';

export interface CartItem {
  productId: string;
  title: string;
  imageUrl?: string;
  packageName: string;
  unitPrice: number;
  deliveryChargePerUnit: number;
  quantity: number;
}

export function getCartOwnerKey(userId?: string | null): string {
  const trimmed = typeof userId === 'string' ? userId.trim() : '';
  return trimmed ? `user:${trimmed}` : 'guest';
}

function normalizeOwnerKey(ownerKey?: string): string {
  const trimmed = typeof ownerKey === 'string' ? ownerKey.trim() : '';
  return trimmed || 'guest';
}

function normalizeQty(value: number): number {
  const parsed = Math.floor(Number(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function getItemsForOwner(
  cartsByOwner: Record<string, CartItem[]>,
  ownerKey: string
): CartItem[] {
  const items = cartsByOwner[ownerKey];
  return Array.isArray(items) ? items : [];
}

interface CartState {
  ownerKey: string;
  cartsByOwner: Record<string, CartItem[]>;
  items: CartItem[];
  setOwner: (ownerKey: string) => void;
  addItem: (item: Omit<CartItem, 'quantity'>, qty?: number) => void;
  updateQty: (productId: string, packageName: string, qty: number) => void;
  removeItem: (productId: string, packageName: string) => void;
  clearCurrentCart: () => void;
  getTotalCount: () => number;
  getSubtotal: () => number;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      ownerKey: 'guest',
      cartsByOwner: {},
      items: [],

      setOwner: (ownerKey) => {
        const key = normalizeOwnerKey(ownerKey);
        const items = getItemsForOwner(get().cartsByOwner, key);
        set({ ownerKey: key, items });
      },

      addItem: (item, qty = 1) => {
        const amount = normalizeQty(qty);
        const ownerKey = normalizeOwnerKey(get().ownerKey);
        const cartsByOwner = get().cartsByOwner;
        const current = getItemsForOwner(cartsByOwner, ownerKey);
        const index = current.findIndex(
          (entry) =>
            entry.productId === item.productId &&
            entry.packageName === item.packageName
        );

        let next: CartItem[];
        if (index >= 0) {
          next = current.map((entry, idx) =>
            idx === index
              ? {
                  ...entry,
                  title: item.title || entry.title,
                  imageUrl: item.imageUrl ?? entry.imageUrl,
                  unitPrice: Number.isFinite(Number(item.unitPrice))
                    ? Number(item.unitPrice)
                    : entry.unitPrice,
                  deliveryChargePerUnit: Number.isFinite(
                    Number(item.deliveryChargePerUnit)
                  )
                    ? Number(item.deliveryChargePerUnit)
                    : entry.deliveryChargePerUnit,
                  quantity: entry.quantity + amount,
                }
              : entry
          );
        } else {
          next = [
            ...current,
            {
              productId: item.productId,
              title: item.title || 'Product',
              imageUrl: item.imageUrl,
              packageName: item.packageName,
              unitPrice: Number(item.unitPrice) || 0,
              deliveryChargePerUnit: Number(item.deliveryChargePerUnit) || 0,
              quantity: amount,
            },
          ];
        }

        set({
          cartsByOwner: { ...cartsByOwner, [ownerKey]: next },
          items: next,
        });
      },

      updateQty: (productId, packageName, qty) => {
        const parsed = Math.floor(Number(qty));
        if (!Number.isFinite(parsed) || parsed < 1) {
          get().removeItem(productId, packageName);
          return;
        }

        const ownerKey = normalizeOwnerKey(get().ownerKey);
        const cartsByOwner = get().cartsByOwner;
        const current = getItemsForOwner(cartsByOwner, ownerKey);
        const next = current.map((entry) =>
          entry.productId === productId && entry.packageName === packageName
            ? { ...entry, quantity: parsed }
            : entry
        );

        set({
          cartsByOwner: { ...cartsByOwner, [ownerKey]: next },
          items: next,
        });
      },

      removeItem: (productId, packageName) => {
        const ownerKey = normalizeOwnerKey(get().ownerKey);
        const cartsByOwner = get().cartsByOwner;
        const current = getItemsForOwner(cartsByOwner, ownerKey);
        const next = current.filter(
          (entry) =>
            !(
              entry.productId === productId &&
              entry.packageName === packageName
            )
        );

        set({
          cartsByOwner: { ...cartsByOwner, [ownerKey]: next },
          items: next,
        });
      },

      clearCurrentCart: () => {
        const ownerKey = normalizeOwnerKey(get().ownerKey);
        const cartsByOwner = get().cartsByOwner;
        set({
          cartsByOwner: { ...cartsByOwner, [ownerKey]: [] },
          items: [],
        });
      },

      getTotalCount: () =>
        get().items.reduce((sum, entry) => sum + (entry.quantity || 0), 0),

      getSubtotal: () =>
        get().items.reduce(
          (sum, entry) =>
            sum + (Number(entry.unitPrice) || 0) * (entry.quantity || 0),
          0
        ),
    }),
    {
      name: CART_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        cartsByOwner: state.cartsByOwner,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) {
          return;
        }
        const key = normalizeOwnerKey(state.ownerKey);
        state.ownerKey = key;
        state.items = getItemsForOwner(state.cartsByOwner || {}, key);
      },
    }
  )
);
