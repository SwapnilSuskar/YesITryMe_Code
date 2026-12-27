import { create } from 'zustand';
import type { AuthUser } from '../types/auth';
import { deleteSecureItem, getSecureItem, setSecureItem } from '../utils/secureStorage';
import { isTokenExpired } from '../utils/token';

export const TOKEN_KEY = 'yesitryme_auth_token';
export const USER_KEY = 'yesitryme_auth_user';

let onLogoutCallback: (() => void) | null = null;

function sanitizeUserSnapshot(user: AuthUser): AuthUser {
  const snapshot = { ...user } as AuthUser & { password?: unknown };
  delete snapshot.password;
  return snapshot;
}

async function clearStoredSession(): Promise<void> {
  await Promise.allSettled([
    deleteSecureItem(TOKEN_KEY),
    deleteSecureItem(USER_KEY),
  ]);
}

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isHydrated: boolean;
  pendingReferralCode: string | null;
  hydrate: () => Promise<void>;
  setSession: (token: string, user: AuthUser) => Promise<void>;
  setUser: (user: AuthUser) => Promise<void>;
  logout: () => Promise<void>;
  registerOnLogout: (cb: () => void) => void;
  setPendingReferralCode: (code: string | null) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  isAuthenticated: false,
  isHydrated: false,
  pendingReferralCode: null,

  hydrate: async () => {
    try {
      const [storedToken, storedUserRaw] = await Promise.all([
        getSecureItem(TOKEN_KEY),
        getSecureItem(USER_KEY),
      ]);

      if (!storedToken || isTokenExpired(storedToken)) {
        await clearStoredSession();
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          isHydrated: true,
        });
        return;
      }

      let parsedUser: AuthUser | null = null;
      if (storedUserRaw) {
        try {
          const parsed = JSON.parse(storedUserRaw) as AuthUser;
          if (parsed && typeof parsed === 'object' && typeof parsed.userId === 'string') {
            parsedUser = sanitizeUserSnapshot(parsed);
          }
        } catch {
          parsedUser = null;
        }
      }

      if (!parsedUser) {
        await clearStoredSession();
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          isHydrated: true,
        });
        return;
      }

      set({
        user: parsedUser,
        token: storedToken,
        isAuthenticated: true,
        isHydrated: true,
      });
    } catch {
      await clearStoredSession();
      set({
        user: null,
        token: null,
        isAuthenticated: false,
        isHydrated: true,
      });
    }
  },

  setSession: async (token, user) => {
    const safeUser = sanitizeUserSnapshot(user);
    await Promise.all([
      setSecureItem(TOKEN_KEY, token),
      setSecureItem(USER_KEY, JSON.stringify(safeUser)),
    ]);
    set({
      user: safeUser,
      token,
      isAuthenticated: true,
      isHydrated: true,
    });
  },

  setUser: async (user) => {
    const safeUser = sanitizeUserSnapshot(user);
    await setSecureItem(USER_KEY, JSON.stringify(safeUser));
    set({ user: safeUser });
  },

  logout: async () => {
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      isHydrated: true,
    });
    await clearStoredSession();
    onLogoutCallback?.();
  },

  registerOnLogout: (cb) => {
    onLogoutCallback = cb;
  },

  setPendingReferralCode: (code) => {
    set({ pendingReferralCode: code ? code.trim() : null });
  },
}));

export async function getAuthToken(): Promise<string | null> {
  const memoryToken = useAuthStore.getState().token;
  if (memoryToken) {
    return memoryToken;
  }

  try {
    return await getSecureItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
