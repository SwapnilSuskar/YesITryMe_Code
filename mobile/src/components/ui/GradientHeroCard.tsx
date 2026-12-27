import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { radius, shadows, spacing } from '../../theme/tokens';

export type GradientHeroVariant = 'brand' | 'dark';

export interface GradientHeroCardProps {
  children: React.ReactNode;
  variant?: GradientHeroVariant;
  rounded?: 'lg' | 'xl';
  padded?: boolean;
  decorative?: boolean;
  colors?: readonly [string, string, ...string[]];
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

const GRADIENT_PRESETS: Record<
  GradientHeroVariant,
  readonly [string, string, ...string[]]
> = {
  brand: ['#9F3000', '#CC3E00', '#DF4F12'],
  dark: ['#0F172A', '#1E293B'],
};

export function GradientHeroCard({
  children,
  variant = 'brand',
  rounded = 'xl',
  padded = true,
  decorative = true,
  colors: customColors,
  onPress,
  accessibilityLabel,
  style,
  contentStyle,
}: GradientHeroCardProps): React.ReactElement {
  const gradientColors = customColors ?? GRADIENT_PRESETS[variant];
  const cardRadius = rounded === 'lg' ? radius.lg : radius.xl;
  const isBrand = variant === 'brand';

  const cardInner = (
    <LinearGradient
      colors={gradientColors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.gradient,
        { borderRadius: cardRadius },
        isBrand ? styles.borderBrand : styles.borderDark,
      ]}
    >
      {decorative ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <View
            style={[
              styles.circleTopRight,
              isBrand ? styles.circleLight : styles.circleDarkAccent,
            ]}
          />
          <View
            style={[
              styles.circleBottomLeft,
              isBrand ? styles.circleWarm : styles.circleDarkSubtle,
            ]}
          />
          <View
            style={[
              styles.circleTopRightInner,
              isBrand ? styles.circleSoftRing : styles.circleDarkRing,
            ]}
          />
        </View>
      ) : null}

      <View
        style={[
          padded && styles.padded,
          contentStyle,
        ]}
      >
        {children}
      </View>
    </LinearGradient>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [
          styles.shadowWrap,
          { borderRadius: cardRadius },
          pressed && styles.pressed,
          style,
        ]}
      >
        {cardInner}
      </Pressable>
    );
  }

  return (
    <View
      style={[
        styles.shadowWrap,
        { borderRadius: cardRadius },
        style,
      ]}
    >
      {cardInner}
    </View>
  );
}

const styles = StyleSheet.create({
  shadowWrap: {
    ...shadows.floating,
  },
  gradient: {
    overflow: 'hidden',
    borderWidth: 1,
    position: 'relative',
  },
  borderBrand: {
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  borderDark: {
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  padded: {
    padding: spacing.xl,
  },
  pressed: {
    opacity: 0.94,
    transform: [{ scale: 0.99 }],
  },
  circleTopRight: {
    position: 'absolute',
    top: -48,
    right: -36,
    width: 156,
    height: 156,
    borderRadius: 78,
  },
  circleTopRightInner: {
    position: 'absolute',
    top: -18,
    right: 44,
    width: 72,
    height: 72,
    borderRadius: 36,
  },
  circleBottomLeft: {
    position: 'absolute',
    bottom: -56,
    left: -40,
    width: 132,
    height: 132,
    borderRadius: 66,
  },
  circleLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  circleWarm: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  circleSoftRing: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  circleDarkAccent: {
    backgroundColor: 'rgba(255, 78, 0, 0.16)',
  },
  circleDarkSubtle: {
    backgroundColor: 'rgba(148, 163, 184, 0.10)',
  },
  circleDarkRing: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
});
