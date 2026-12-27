import {
  AxiosHeaders,
  create as createAxios,
  isAxiosError,
  type AxiosError,
  type InternalAxiosRequestConfig,
} from 'axios';
import { API_PATHS, API_URL } from '../config/api';
import { TOKEN_KEY, useAuthStore } from '../store/useAuthStore';
import { useNetworkStore } from '../store/useNetworkStore';
import type { ApiErrorInfo } from '../types/auth';
import { getSecureItem } from '../utils/secureStorage';
import { isTokenExpired } from '../utils/token';

export const SKIP_AUTH_REDIRECT_HEADER = 'X-Skip-Auth-Redirect';
export const SESSION_EXPIRED_ERROR_MESSAGE = 'SESSION_EXPIRED';

type ExtendedAxiosRequestConfig = InternalAxiosRequestConfig & {
  _skipAuthRedirect?: boolean;
};

const PUBLIC_AUTH_EXACT_PATHS = new Set<string>([
  API_PATHS.auth.login,
  API_PATHS.auth.signup,
  API_PATHS.auth.sendOtp,
  API_PATHS.auth.verifyOtp,
  API_PATHS.auth.checkMobile,
  API_PATHS.auth.lookupSponsorById,
  API_PATHS.auth.lookupSponsorByMobile,
  API_PATHS.auth.forgotPasswordSendOtp,
  API_PATHS.auth.forgotPasswordReset,
]);

const PUBLIC_AUTH_PREFIXES = ['/api/auth/referral/', '/api/auth/lookup-sponsor'];

function extractPath(url?: string): string {
  if (!url) {
    return '';
  }

  const withoutOrigin = url.replace(/^https?:\/\/[^/]+/i, '');
  const withoutQuery = withoutOrigin.split('?')[0].split('#')[0];
  if (!withoutQuery) {
    return '';
  }
  return withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
}

function isPublicAuthEndpoint(url?: string): boolean {
  const path = extractPath(url);
  if (!path) {
    return false;
  }

  if (PUBLIC_AUTH_EXACT_PATHS.has(path)) {
    return true;
  }

  return PUBLIC_AUTH_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function isLoginEndpoint(url?: string): boolean {
  return extractPath(url) === API_PATHS.auth.login;
}

function ensureHeaders(config: InternalAxiosRequestConfig): AxiosHeaders {
  if (config.headers instanceof AxiosHeaders) {
    return config.headers;
  }
  const headers = new AxiosHeaders(config.headers);
  config.headers = headers;
  return headers;
}

function consumeSkipAuthRedirect(config: ExtendedAxiosRequestConfig): boolean {
  const headers = ensureHeaders(config);
  const raw = headers.get(SKIP_AUTH_REDIRECT_HEADER);
  if (raw !== undefined && raw !== null) {
    headers.delete(SKIP_AUTH_REDIRECT_HEADER);
    if (raw === true || String(raw).toLowerCase() === 'true' || raw === '1') {
      config._skipAuthRedirect = true;
      return true;
    }
  }
  return Boolean(config._skipAuthRedirect);
}

async function resolveAuthToken(): Promise<string | null> {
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

export const apiClient = createAxios({
  baseURL: API_URL,
  timeout: 20000,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const extConfig = config as ExtendedAxiosRequestConfig;
    const headers = ensureHeaders(extConfig);

    consumeSkipAuthRedirect(extConfig);

    if (typeof FormData !== 'undefined' && extConfig.data instanceof FormData) {
      headers.delete('Content-Type');
    }

    if (isPublicAuthEndpoint(extConfig.url)) {
      return extConfig;
    }

    const token = await resolveAuthToken();
    if (!token) {
      return extConfig;
    }

    if (isTokenExpired(token)) {
      await useAuthStore.getState().logout();
      return Promise.reject(new Error(SESSION_EXPIRED_ERROR_MESSAGE));
    }

    headers.set('Authorization', `Bearer ${token}`);
    return extConfig;
  },
  (error: unknown) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const status = error.response?.status;
    const config = error.config as ExtendedAxiosRequestConfig | undefined;

    if (status === 401) {
      const skipRedirect = Boolean(config?._skipAuthRedirect);
      if (!skipRedirect && !isLoginEndpoint(config?.url)) {
        await useAuthStore.getState().logout();
      }
    }

    return Promise.reject(error);
  }
);

export function extractApiError(
  error: unknown,
  fallback = 'Something went wrong. Please try again.'
): ApiErrorInfo {
  const networkOffline = useNetworkStore.getState().isOffline;

  if (error instanceof Error && error.message === SESSION_EXPIRED_ERROR_MESSAGE) {
    return {
      message: 'Your session has expired. Please sign in again.',
      status: 401,
      isNetworkError: false,
      isOffline: false,
      isAuthError: true,
    };
  }

  if (isAxiosError(error)) {
    const status = error.response?.status ?? 0;
    const data = error.response?.data as
      | { message?: unknown; error?: unknown }
      | undefined;

    const serverMessage =
      typeof data?.message === 'string' && data.message.trim()
        ? data.message.trim()
        : typeof data?.error === 'string' && data.error.trim()
          ? data.error.trim()
          : '';

    const isTimeout =
      error.code === 'ECONNABORTED' ||
      error.message.toLowerCase().includes('timeout');

    if (isTimeout) {
      return {
        message: 'Request timed out. Please check your connection and try again.',
        status: 0,
        isNetworkError: true,
        isOffline: networkOffline,
        isAuthError: false,
      };
    }

    if (!error.response) {
      return {
        message: networkOffline
          ? 'You appear to be offline. Please check your internet connection.'
          : 'Unable to reach the server. Please check your internet connection and try again.',
        status: 0,
        isNetworkError: true,
        isOffline: networkOffline,
        isAuthError: false,
      };
    }

    if (status === 401) {
      return {
        message: serverMessage || 'Unauthorized. Please sign in again.',
        status: 401,
        isNetworkError: false,
        isOffline: false,
        isAuthError: true,
      };
    }

    if (status === 429) {
      return {
        message:
          serverMessage ||
          'Too many requests. Please wait a moment and try again.',
        status: 429,
        isNetworkError: false,
        isOffline: false,
        isAuthError: false,
      };
    }

    return {
      message: serverMessage || fallback,
      status,
      isNetworkError: false,
      isOffline: false,
      isAuthError: false,
    };
  }

  if (error instanceof Error && error.message.trim()) {
    return {
      message: error.message.trim(),
      status: 0,
      isNetworkError: false,
      isOffline: networkOffline,
      isAuthError: false,
    };
  }

  return {
    message: fallback,
    status: 0,
    isNetworkError: false,
    isOffline: networkOffline,
    isAuthError: false,
  };
}
