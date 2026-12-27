import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { ChevronRight } from 'lucide-react-native';

import {
  colors,
  fonts,
  radius,
  spacing,
  touchTarget,
  type StatusTone,
} from '../../theme/tokens';
import { Badge } from './Badge';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  /** Optional leading icon rendered inside a tinted rounded chip. */
  icon?: React.ReactNode;
  iconBg?: string;
  iconBorder?: string;
  /** Optional custom leading element (e.g. avatar or thumbnail). Overrides icon chip. */
  leading?: React.ReactNode;
  /** Right-aligned primary value (uses tabular numerals for aligned amounts). */
  value?: string;
  valueColor?: string;
  /** Optional compact status badge on the trailing side. */
  badge?: {
    label: string;
    tone?: StatusTone;
  };
  /** Custom trailing element (switch, action button, etc.). */
  trailing?: React.ReactNode;
  /** Show trailing chevron. Defaults to true when onPress is provided and no custom trailing is set. */
  showChevron?: boolean;
  /** Render a hairline bottom divider. */
  divider?: boolean;
  /** Apply destructive danger styling for rows like Sign out or Delete account. */
  destructive?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  titleNumberOfLines?: number;
  subtitleNumberOfLines?: number;
  titleStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const ICON_CHIP_SIZE = 40;

export function ListRow({
  title,
  subtitle,
  icon,
  iconBg,
  iconBorder,
  leading,
  value,
  valueColor,
  badge,
  trailing,
  showChevron,
  divider = false,
  destructive = false,
  disabled = false,
  onPress,
  titleNumberOfLines = 1,
  subtitleNumberOfLines = 2,
  titleStyle,
  style,
  accessibilityLabel,
}: ListRowProps): React.ReactElement {
  const isInteractive = Boolean(onPress) && !disabled;
  const shouldShowChevron =
    showChevron ?? (Boolean(onPress) && trailing === undefined);

  const chipBg = iconBg ?? (destructive ? colors.danger.bg : colors.slate[100]);
  const chipBorder =
    iconBorder ?? (destructive ? colors.danger.border : colors.slate[200]);

  const hasLeading = Boolean(leading || icon);

  const content = (
    <>
      <View style={styles.rowInner}>
        {leading ? (
          <View style={styles.leadingCustom}>{leading}</View>
        ) : icon ? (
          <View
            style={[
              styles.iconChip,
              {
                backgroundColor: chipBg,
                borderColor: chipBorder,
              },
            ]}
          >
            {icon}
          </View>
        ) : null}

        <View style={styles.textColumn}>
          <Text
            numberOfLines={titleNumberOfLines}
            style={[
              styles.title,
              destructive && styles.titleDestructive,
              titleStyle,
            ]}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={subtitleNumberOfLines}
              style={styles.subtitle}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.trailing}>
          {value ? (
            <Text
              numberOfLines={1}
              style={[
                styles.value,
                valueColor ? { color: valueColor } : null,
              ]}
            >
              {value}
            </Text>
          ) : null}

          {badge ? (
            <Badge label={badge.label} tone={badge.tone ?? 'neutral'} />
          ) : null}

          {trailing}

          {shouldShowChevron ? (
            <ChevronRight
              size={18}
              color={destructive ? colors.danger.solid : colors.slate[400]}
              strokeWidth={2}
            />
          ) : null}
        </View>
      </View>

      {divider ? (
        <View
          style={[
            styles.divider,
            hasLeading && styles.dividerIndented,
          ]}
        />
      ) : null}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={
          accessibilityLabel ??
          (subtitle ? `${title}, ${subtitle}` : title)
        }
        accessibilityState={{ disabled }}
        style={({ pressed }) => [
          styles.container,
          pressed &&
            isInteractive &&
            (destructive ? styles.pressedDestructive : styles.pressed),
          disabled && styles.disabled,
          style,
        ]}
      >
        {content}
      </Pressable>
    );
  }

  return (
    <View style={[styles.container, disabled && styles.disabled, style]}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: touchTarget + 8,
    justifyContent: 'center',
    backgroundColor: colors.transparent,
  },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  pressed: {
    backgroundColor: colors.slate[50],
  },
  pressedDestructive: {
    backgroundColor: colors.danger.bg,
  },
  disabled: {
    opacity: 0.5,
  },
  leadingCustom: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconChip: {
    width: ICON_CHIP_SIZE,
    height: ICON_CHIP_SIZE,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textColumn: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text.primary,
  },
  titleDestructive: {
    color: colors.danger.text,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text.muted,
    marginTop: 2,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  value: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text.primary,
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.slate[200],
    marginLeft: spacing.lg,
    marginRight: spacing.lg,
  },
  dividerIndented: {
    marginLeft: spacing.lg + ICON_CHIP_SIZE + spacing.md,
  },
});
