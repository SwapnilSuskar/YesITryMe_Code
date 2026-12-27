import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const PENDING_PAYMENTS_STORAGE_KEY = 'yesitryme_pending_payments_v1';

export type PendingPaymentPurpose = 'wallet_topup' | 'product_order';

export interface PendingPaymentEntry {
  orderId: string;
  purpose: PendingPaymentPurpose;
  amountInr: number;
  referenceId?: string;
  createdAt: string;
}

interface PendingPaymentState {
  byUser: Record<string, PendingPaymentEntry[]>;
  setPending: (userId: string, entry: PendingPaymentEntry) => void;
  clearPending: (userId: string, orderId: string) => void;
  getPending: (userId: string) => PendingPaymentEntry[];
}

function normalizeKey(value?: string): string {
  return typeof value === 'string' ? value.trim() : '';
}

export const usePendingPaymentStore = create<PendingPaymentState>()(
  persist(
    (set, get) => ({
      byUser: {},

      setPending: (userId, entry) => {
        const uid = normalizeKey(userId);
        const orderId = normalizeKey(entry.orderId);
        if (!uid || !orderId) {
          return;
        }

        const current = Array.isArray(get().byUser[uid])
          ? get().byUser[uid]
          : [];
        const normalizedEntry: PendingPaymentEntry = {
          orderId,
          purpose: entry.purpose,
          amountInr: Number(entry.amountInr) || 0,
          ...(entry.referenceId ? { referenceId: entry.referenceId } : {}),
          createdAt: entry.createdAt || new Date().toISOString(),
        };

        const filtered = current.filter((item) => item.orderId !== orderId);
        set({
          byUser: {
            ...get().byUser,
            [uid]: [normalizedEntry, ...filtered],
          },
        });
      },

      clearPending: (userId, orderId) => {
        const uid = normalizeKey(userId);
        const oid = normalizeKey(orderId);
        if (!uid || !oid) {
          return;
        }

        const current = get().byUser[uid];
        if (!Array.isArray(current) || current.length === 0) {
          return;
        }

        const next = current.filter((item) => item.orderId !== oid);
        const updatedMap = { ...get().byUser };
        if (next.length > 0) {
          updatedMap[uid] = next;
        } else {
          delete updatedMap[uid];
        }

        set({ byUser: updatedMap });
      },

      getPending: (userId) => {
        const uid = normalizeKey(userId);
        if (!uid) {
          return [];
        }
        const list = get().byUser[uid];
        return Array.isArray(list) ? list : [];
      },
    }),
    {
      name: PENDING_PAYMENTS_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        byUser: state.byUser,
      }),
    }
  )
);
