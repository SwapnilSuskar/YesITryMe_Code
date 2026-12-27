import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  touchTarget,
} from '../../theme/tokens';

export interface SegmentedTabOption<T extends string = string> {
  value: T;
  label: string;
  badge?: string | number;
  accessibilityLabel?: string;
}

export type SegmentedTabsVariant = 'elevated' | 'brand';
export type SegmentedTabsSize = 'md' | 'sm';

export interface SegmentedTabsProps<T extends string = string> {
  options: readonly SegmentedTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  variant?: SegmentedTabsVariant;
  size?: SegmentedTabsSize;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

const TRACK_PADDING = 4;

export function SegmentedTabs<T extends string = string>({
  options,
  value,
  onChange,
  variant = 'elevated',
  size = 'md',
  fullWidth = true,
  style,
}: SegmentedTabsProps<T>): React.ReactElement {
  const [trackWidth, setTrackWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const [translateX] = useState(() => new Animated.Value(0));
  const hasMeasuredRef = useRef(false);

  const count = Math.max(1, options.length);
  const innerWidth = Math.max(0, trackWidth - TRACK_PADDING * 2);
  const segmentWidth = innerWidth / count;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {
        // Leave default animated indicator transition on preference read failure.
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
    if (segmentWidth <= 0) {
      return;
    }
    const targetX = activeIndex * segmentWidth;

    if (!hasMeasuredRef.current || reduceMotion) {
      translateX.setValue(targetX);
      hasMeasuredRef.current = true;
      return;
    }

    const animation = Animated.spring(translateX, {
      toValue: targetX,
      damping: 24,
      stiffness: 300,
      mass: 0.75,
      useNativeDriver: true,
    });
    animation.start();

    return () => {
      animation.stop();
    };
  }, [activeIndex, segmentWidth, reduceMotion, translateX]);

  const handleLayout = (event: LayoutChangeEvent): void => {
    const nextWidth = event.nativeEvent.layout.width;
    if (Math.abs(nextWidth - trackWidth) > 0.5) {
      setTrackWidth(nextWidth);
    }
  };

  const isBrand = variant === 'brand';
  const showAnimatedPill = segmentWidth > 0;

  return (
    <View
      onLayout={handleLayout}
      accessibilityRole="tablist"
      style={[
        styles.track,
        fullWidth && styles.fullWidth,
        isBrand && styles.trackBrand,
        style,
      ]}
    >
      {showAnimatedPill ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.indicator,
            size === 'md' ? styles.indicatorMd : styles.indicatorSm,
            isBrand ? styles.indicatorBrand : styles.indicatorElevated,
            {
              width: segmentWidth,
              transform: [{ translateX }],
            },
          ]}
        />
      ) : null}

      {options.map((option) => {
        const selected = option.value === value;
        const badgeText =
          option.badge !== undefined && option.badge !== null
            ? typeof option.badge === 'number' && option.badge > 99
              ? '99+'
              : String(option.badge)
            : null;

        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (!selected) {
                onChange(option.value);
              }
            }}
            accessibilityRole="tab"
            accessibilityLabel={
              option.accessibilityLabel ??
              (badgeText ? `${option.label}, ${badgeText}` : option.label)
            }
            accessibilityState={{ selected }}
            hitSlop={size === 'sm' ? { top: 4, bottom: 4 } : undefined}
            style={({ pressed }) => [
              styles.segment,
              size === 'md' ? styles.segmentMd : styles.segmentSm,
              !showAnimatedPill &&
                selected &&
                (isBrand ? styles.fallbackActiveBrand : styles.fallbackActiveElevated),
              pressed && !selected && styles.segmentPressed,
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                size === 'sm' && styles.labelSm,
                selected
                  ? isBrand
                    ? styles.labelActiveBrand
                    : styles.labelActiveElevated
                  : styles.labelInactive,
              ]}
            >
              {option.label}
            </Text>

            {badgeText !== null ? (
              <View
                style={[
                  styles.badge,
                  selected
                    ? isBrand
                      ? styles.badgeActiveBrand
                      : styles.badgeActiveElevated
                    : styles.badgeInactive,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.badgeText,
                    selected
                      ? isBrand
                        ? styles.badgeTextActiveBrand
                        : styles.badgeTextActiveElevated
                      : styles.badgeTextInactive,
                  ]}
                >
                  {badgeText}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.slate[100],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.slate[200],
    padding: TRACK_PADDING,
    position: 'relative',
  },
  trackBrand: {
    backgroundColor: colors.slate[100],
    borderColor: colors.slate[200],
  },
  fullWidth: {
    width: '100%',
  },
  indicator: {
    position: 'absolute',
    top: TRACK_PADDING,
    left: TRACK_PADDING,
    bottom: TRACK_PADDING,
    borderRadius: radius.md,
  },
  indicatorMd: {
    minHeight: touchTarget - TRACK_PADDING * 2,
  },
  indicatorSm: {
    minHeight: 40,
  },
  indicatorElevated: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.slate[200],
    ...shadows.subtle,
  },
  indicatorBrand: {
    backgroundColor: colors.brand.solid,
    ...shadows.subtle,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    gap: spacing.xs + 2,
    zIndex: 1,
  },
  segmentMd: {
    minHeight: touchTarget - TRACK_PADDING * 2,
    paddingVertical: spacing.xs + 2,
  },
  segmentSm: {
    minHeight: 40,
    paddingVertical: spacing.xs,
  },
  fallbackActiveElevated: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.slate[200],
    ...shadows.subtle,
  },
  fallbackActiveBrand: {
    backgroundColor: colors.brand.solid,
    ...shadows.subtle,
  },
  segmentPressed: {
    opacity: 0.72,
  },
  label: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 18,
  },
  labelSm: {
    fontSize: 13,
    lineHeight: 17,
  },
  labelActiveElevated: {
    color: colors.slate[900],
  },
  labelActiveBrand: {
    color: colors.white,
  },
  labelInactive: {
    fontFamily: fonts.medium,
    color: colors.slate[600],
  },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: radius.full,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeActiveElevated: {
    backgroundColor: colors.brand.softBg,
  },
  badgeActiveBrand: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  badgeInactive: {
    backgroundColor: colors.slate[200],
  },
  badgeText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    lineHeight: 13,
    fontVariant: ['tabular-nums'],
  },
  badgeTextActiveElevated: {
    color: colors.brand.softText,
  },
  badgeTextActiveBrand: {
    color: colors.white,
  },
  badgeTextInactive: {
    color: colors.slate[600],
  },
});
