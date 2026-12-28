import React, { useEffect, useRef } from 'react';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import NetInfo from '@react-native-community/netinfo';
import { Platform, Pressable } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { Stack, router, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft } from 'lucide-react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import { colors, fonts, touchTarget } from '@/theme/tokens';
import { tapLight } from '@/utils/haptics';

function getFallbackRoute(routeName: string): Href {
  if (routeName.startsWith('shop/orders/') && routeName !== 'shop/orders/index') {
    return '/shop/orders' as Href;
  }
  if (routeName.startsWith('shop/')) {
    return '/(tabs)/shop' as Href;
  }
  if (routeName.startsWith('wallet/')) {
    return '/(tabs)/wallet' as Href;
  }
  if (routeName.startsWith('recharge/')) {
    return '/(tabs)/recharge' as Href;
  }
  if (routeName.startsWith('account/') || routeName.startsWith('info/')) {
    return '/(tabs)/account' as Href;
  }
  if (routeName.startsWith('earn/tasks/') && routeName !== 'earn/tasks/index') {
    return '/earn/tasks' as Href;
  }
  return '/(tabs)' as Href;
}

function StackBackButton({
  routeName,
  canGoBack,
}: {
  routeName: string;
  canGoBack: boolean;
}): React.ReactElement {
  return (
    <Pressable
      onPress={() => {
        void tapLight();
        if (canGoBack || router.canGoBack()) {
          router.back();
        } else {
          router.replace(getFallbackRoute(routeName));
        }
      }}
      accessibilityRole="button"
      accessibilityLabel="Go back"
      hitSlop={6}
      style={({ pressed }) => ({
        width: touchTarget,
        height: touchTarget,
        borderRadius: touchTarget / 2,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: Platform.OS === 'web' ? 4 : -6,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <ArrowLeft size={22} color={colors.slate[900]} strokeWidth={2.2} />
    </Pressable>
  );
}

SplashScreen.preventAutoHideAsync().catch(() => {
  // Ignore if splash screen is already prevented or unavailable
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      gcTime: 5 * 60_000,
    },
    mutations: {
      // Never auto-retry payments, recharges, transfers, or payouts
      retry: 0,
    },
  },
});

function extractReferralCode(url: string): string | null {
  try {
    const parsed = Linking.parse(url);
    const rawParam = parsed.queryParams?.referrer_code;
    const candidate = Array.isArray(rawParam) ? rawParam[0] : rawParam;
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  } catch {
    // Fallback to regex extraction below
  }

  const match = url.match(/[?&]referrer_code=([^&#]+)/i);
  if (!match?.[1]) {
    return null;
  }

  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded.length > 0 ? decoded : null;
  } catch {
    return match[1].trim() || null;
  }
}

export default function RootLayout(): React.ReactElement | null {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  const isHydrated = useAuthStore((state) => state.isHydrated);
  const hydrate = useAuthStore((state) => state.hydrate);
  const registerOnLogout = useAuthStore((state) => state.registerOnLogout);
  const setPendingReferralCode = useAuthStore(
    (state) => state.setPendingReferralCode,
  );

  const pendingReferralRedirectRef = useRef<string | null>(null);
  const lastHandledUrlRef = useRef<string | null>(null);
  const isReady = (fontsLoaded || Boolean(fontError)) && isHydrated;

  useEffect(() => {
    registerOnLogout(() => {
      queryClient.clear();
    });
  }, [registerOnLogout]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (Platform.OS === 'web') {
      const updateWebNetwork = (): void => {
        const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
        useNetworkStore.getState().setNetworkState({
          isConnected: online,
          isInternetReachable: online,
        });
      };

      updateWebNetwork();
      if (typeof window !== 'undefined') {
        window.addEventListener('online', updateWebNetwork);
        window.addEventListener('offline', updateWebNetwork);
        return () => {
          window.removeEventListener('online', updateWebNetwork);
          window.removeEventListener('offline', updateWebNetwork);
        };
      }
      return undefined;
    }

    const unsubscribe = NetInfo.addEventListener((state) => {
      useNetworkStore.getState().setNetworkState({
        isConnected: Boolean(state.isConnected),
        isInternetReachable: state.isInternetReachable,
      });
    });

    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const handleIncomingUrl = (url: string | null): void => {
      if (!url || lastHandledUrlRef.current === url) {
        return;
      }

      const code = extractReferralCode(url);
      if (!code) {
        return;
      }

      lastHandledUrlRef.current = url;

      const authState = useAuthStore.getState();
      if (!authState.isHydrated) {
        setPendingReferralCode(code);
        pendingReferralRedirectRef.current = code;
        return;
      }

      if (!authState.isAuthenticated) {
        setPendingReferralCode(code);
        router.push('/(auth)/signup');
      }
    };

    void Linking.getInitialURL()
      .then((initialUrl) => {
        handleIncomingUrl(initialUrl);
      })
      .catch(() => {
        // Ignore initial URL read errors
      });

    const subscription = Linking.addEventListener('url', ({ url }) => {
      handleIncomingUrl(url);
    });

    return () => {
      subscription.remove();
    };
  }, [setPendingReferralCode]);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    SplashScreen.hideAsync().catch(() => {
      // Ignore splash hide errors
    });

    if (pendingReferralRedirectRef.current) {
      pendingReferralRedirectRef.current = null;
      if (!useAuthStore.getState().isAuthenticated) {
        router.push('/(auth)/signup');
      } else {
        setPendingReferralCode(null);
      }
    }
  }, [isReady, setPendingReferralCode]);

  if (!isReady) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" />
          <Stack
            screenOptions={({ route }) => ({
              contentStyle: { backgroundColor: colors.background },
              headerStyle: { backgroundColor: colors.white },
              headerTintColor: colors.slate[900],
              headerTitleStyle: {
                fontFamily: fonts.semiBold,
                fontSize: 17,
                color: colors.slate[900],
              },
              headerShadowVisible: false,
              headerBackButtonDisplayMode: 'minimal',
              headerLeft: ({ canGoBack }) => (
                <StackBackButton
                  routeName={route.name}
                  canGoBack={Boolean(canGoBack)}
                />
              ),
              animation: 'slide_from_right',
            })}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen
              name="(auth)"
              options={{ headerShown: false, presentation: 'modal' }}
            />
            <Stack.Screen
              name="+not-found"
              options={{ title: 'Page Not Found' }}
            />
          </Stack>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
