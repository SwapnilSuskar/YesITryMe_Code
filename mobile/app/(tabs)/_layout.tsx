import React, { useEffect } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Tabs, router, type Href } from 'expo-router';
import {
  Home,
  ShoppingBag,
  Smartphone,
  User,
  Wallet,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HeaderActions } from '@/components/HeaderActions';
import { BrandLogo } from '@/components/ui';
import { getUnreadNotificationCount } from '@/services/homeApi';
import { queryKeys } from '@/services/queries';
import { useAuthStore } from '@/store/useAuthStore';
import { getCartOwnerKey, useCartStore } from '@/store/useCartStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import { colors, fonts, spacing } from '@/theme/tokens';
import { tapLight } from '@/utils/haptics';

function BrandHeaderTitle(): React.ReactElement {
  return (
    <View style={styles.brandHeader}>
      <BrandLogo size={28} />
      <Text style={styles.brandTitle}>YesITryMe</Text>
    </View>
  );
}

export default function TabsLayout(): React.ReactElement {
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 8);

  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const cartCount = useCartStore((state) =>
    state.items.reduce((sum, entry) => sum + (entry.quantity || 0), 0),
  );

  // Sync cart owner whenever auth user changes.
  useEffect(() => {
    useCartStore
      .getState()
      .setOwner(user ? getCartOwnerKey(user.userId) : 'guest');
  }, [user]);

  const unreadQuery = useQuery({
    queryKey: queryKeys.notifications.unreadCount,
    queryFn: getUnreadNotificationCount,
    enabled: isAuthenticated && !isOffline,
    staleTime: 30_000,
    refetchInterval: () => {
      if (!isAuthenticated || isOffline) {
        return false;
      }
      if (AppState.currentState !== 'active') {
        return false;
      }
      return 60_000;
    },
    refetchIntervalInBackground: false,
  });

  // Immediately refresh unread count when app returns to foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isAuthenticated && !isOffline) {
        void unreadQuery.refetch();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [isAuthenticated, isOffline, unreadQuery]);

  const unreadCount = isAuthenticated ? (unreadQuery.data ?? 0) : 0;

  const handleBellPress = (): void => {
    void tapLight();
    router.push((isAuthenticated ? '/notifications' : '/(auth)/login') as Href);
  };

  const handleCartPress = (): void => {
    void tapLight();
    router.push('/shop/cart' as Href);
  };

  return (
    <Tabs
      screenOptions={{
        headerStyle: styles.header,
        headerTitleStyle: styles.headerTitle,
        headerTitleAlign: 'left',
        headerShadowVisible: false,
        headerRight: () => (
          <HeaderActions
            unreadCount={unreadCount}
            cartCount={cartCount}
            onBellPress={handleBellPress}
            onCartPress={handleCartPress}
          />
        ),
        tabBarActiveTintColor: colors.brand.solid,
        tabBarInactiveTintColor: colors.slate[500],
        tabBarStyle: {
          backgroundColor: colors.white,
          borderTopColor: colors.slate[200],
          borderTopWidth: 1,
          height: 58 + bottomInset,
          paddingTop: 6,
          paddingBottom: bottomInset,
        },
        tabBarLabelStyle: styles.tabBarLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          headerTitle: () => <BrandHeaderTitle />,
          tabBarIcon: ({ color, size }) => (
            <Home size={size} color={color} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="shop"
        options={{
          title: 'Shop',
          tabBarIcon: ({ color, size }) => (
            <ShoppingBag size={size} color={color} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="recharge"
        options={{
          title: 'Recharge',
          tabBarIcon: ({ color, size }) => (
            <Smartphone size={size} color={color} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          title: 'Wallet',
          tabBarIcon: ({ color, size }) => (
            <Wallet size={size} color={color} strokeWidth={2} />
          ),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Account',
          tabBarIcon: ({ color, size }) => (
            <User size={size} color={color} strokeWidth={2} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.slate[200],
  },
  headerTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 18,
    color: colors.text.primary,
  },
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  brandTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    color: colors.text.primary,
  },
  tabBarLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    marginTop: 2,
  },
});
