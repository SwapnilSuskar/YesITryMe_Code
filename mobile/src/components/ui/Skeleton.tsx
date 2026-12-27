import React, { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors, radius, shadows, spacing } from '../../theme/tokens';

export interface SkeletonBlockProps {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

const PULSE_MIN_OPACITY = 0.45;
const PULSE_MAX_OPACITY = 0.95;
const REDUCE_MOTION_OPACITY = 0.7;

function useSkeletonOpacity(): Animated.Value {
  const [opacity] = useState(() => new Animated.Value(REDUCE_MOTION_OPACITY));
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {
        // Leave default pulsing animation on preference read failure.
      });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(REDUCE_MOTION_OPACITY);
      return;
    }

    opacity.setValue(PULSE_MIN_OPACITY);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: PULSE_MAX_OPACITY,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: PULSE_MIN_OPACITY,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();

    return () => {
      loop.stop();
    };
  }, [reduceMotion, opacity]);

  return opacity;
}

export function SkeletonBlock({
  width = '100%',
  height = 14,
  borderRadius = radius.sm,
  style,
}: SkeletonBlockProps): React.ReactElement {
  const opacity = useSkeletonOpacity();

  return (
    <Animated.View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.block,
        {
          width,
          height,
          borderRadius,
          opacity,
        },
        style,
      ]}
    />
  );
}

export interface SkeletonCardProps {
  lines?: number;
  showAvatar?: boolean;
  showHeaderBadge?: boolean;
  style?: StyleProp<ViewStyle>;
}

const LINE_WIDTHS: readonly DimensionValue[] = ['88%', '64%', '76%', '48%'];

export function SkeletonCard({
  lines = 2,
  showAvatar = true,
  showHeaderBadge = false,
  style,
}: SkeletonCardProps): React.ReactElement {
  const opacity = useSkeletonOpacity();
  const safeLineCount = Math.max(0, Math.min(lines, 5));

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.card, style]}
    >
      <View style={styles.cardHeader}>
        {showAvatar ? (
          <Animated.View style={[styles.block, styles.avatar, { opacity }]} />
        ) : null}

        <View style={styles.headerText}>
          <Animated.View
            style={[styles.block, styles.titleLine, { opacity }]}
          />
          <Animated.View
            style={[styles.block, styles.subtitleLine, { opacity }]}
          />
        </View>

        {showHeaderBadge ? (
          <Animated.View style={[styles.block, styles.badge, { opacity }]} />
        ) : null}
      </View>

      {safeLineCount > 0 ? (
        <View style={styles.lines}>
          {Array.from({ length: safeLineCount }).map((_, index) => (
            <Animated.View
              key={index}
              style={[
                styles.block,
                styles.bodyLine,
                {
                  width: LINE_WIDTHS[index % LINE_WIDTHS.length],
                  opacity,
                },
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

export interface SkeletonListProps {
  count?: number;
  gap?: number;
  showAvatar?: boolean;
  showHeaderBadge?: boolean;
  lines?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonList({
  count = 4,
  gap = spacing.md,
  showAvatar = true,
  showHeaderBadge = true,
  lines = 2,
  style,
}: SkeletonListProps): React.ReactElement {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading content"
      style={[styles.list, { gap }, style]}
    >
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonCard
          key={index}
          showAvatar={showAvatar}
          showHeaderBadge={showHeaderBadge}
          lines={lines}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    backgroundColor: colors.slate[200],
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    ...shadows.subtle,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
  },
  headerText: {
    flex: 1,
    gap: spacing.xs + 2,
  },
  titleLine: {
    width: '56%',
    height: 14,
    borderRadius: radius.xs,
  },
  subtitleLine: {
    width: '36%',
    height: 11,
    borderRadius: radius.xs,
  },
  badge: {
    width: 58,
    height: 22,
    borderRadius: radius.full,
  },
  lines: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  bodyLine: {
    height: 12,
    borderRadius: radius.xs,
  },
  list: {
    width: '100%',
  },
});
