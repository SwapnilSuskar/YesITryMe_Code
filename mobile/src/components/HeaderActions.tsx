import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, type Href } from 'expo-router';
import { Bell, ShoppingCart } from 'lucide-react-native';

import { useAuthStore } from '@/store/useAuthStore';
import {
  colors,
  fonts,
  radius,
  spacing,
  touchTarget,
} from '@/theme/tokens';

export interface HeaderActionsProps {
  unreadCount?: number;
  cartCount?: number;
  onBellPress?: () => void;
  onCartPress?: () => void;
}

function formatBadgeCount(count: number): string {
  if (count > 99) {
    return '99+';
  }
  return String(Math.max(0, Math.floor(count)));
}

export function HeaderActions({
  unreadCount = 0,
  cartCount = 0,
  onBellPress,
  onCartPress,
}: HeaderActionsProps): React.ReactElement {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  const safeUnread = Number.isFinite(unreadCount) ? Math.max(0, unreadCount) : 0;
  const safeCart = Number.isFinite(cartCount) ? Math.max(0, cartCount) : 0;

  const handleBellPress = (): void => {
    if (onBellPress) {
      onBellPress();
      return;
    }

    if (!isAuthenticated) {
      router.push('/(auth)/login');
      return;
    }

    router.push('/notifications' as Href);
  };

  const handleCartPress = (): void => {
    if (onCartPress) {
      onCartPress();
      return;
    }

    router.push('/shop/cart' as Href);
  };

  return (
    <View style={styles.container}>
      <Pressable
        onPress={handleBellPress}
        accessibilityRole="button"
        accessibilityLabel={
          safeUnread > 0
            ? `Notifications, ${safeUnread > 99 ? 'more than 99' : safeUnread} unread`
            : 'Notifications'
        }
        hitSlop={4}
        style={({ pressed }) => [
          styles.iconButton,
          pressed && styles.iconButtonPressed,
        ]}
      >
        <Bell size={22} color={colors.slate[700]} strokeWidth={2} />
        {safeUnread > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText} numberOfLines={1}>
              {formatBadgeCount(safeUnread)}
            </Text>
          </View>
        ) : null}
      </Pressable>

      <Pressable
        onPress={handleCartPress}
        accessibilityRole="button"
        accessibilityLabel={
          safeCart > 0
            ? `Cart, ${safeCart > 99 ? 'more than 99' : safeCart} items`
            : 'Cart'
        }
        hitSlop={4}
        style={({ pressed }) => [
          styles.iconButton,
          pressed && styles.iconButtonPressed,
        ]}
      >
        <ShoppingCart size={22} color={colors.slate[700]} strokeWidth={2} />
        {safeCart > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText} numberOfLines={1}>
              {formatBadgeCount(safeCart)}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: spacing.xs,
  },
  iconButton: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  iconButtonPressed: {
    backgroundColor: colors.slate[100],
  },
  badge: {
    position: 'absolute',
    top: 5,
    right: 4,
    minWidth: 19,
    height: 19,
    borderRadius: radius.full,
    backgroundColor: colors.brand.solid,
    borderWidth: 1.5,
    borderColor: colors.white,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 12,
    color: colors.white,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
});
