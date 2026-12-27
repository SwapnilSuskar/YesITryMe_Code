import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors, radius, spacing, touchTarget, typography } from '../../theme/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'md' | 'sm';

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

interface VariantPalette {
  bg: string;
  bgPressed: string;
  border: string;
  text: string;
}

const VARIANT_PALETTES: Record<ButtonVariant, VariantPalette> = {
  primary: {
    bg: colors.brand.solid,
    bgPressed: colors.brand.solidPressed,
    border: colors.brand.solid,
    text: colors.white,
  },
  secondary: {
    bg: colors.slate[100],
    bgPressed: colors.slate[200],
    border: colors.slate[200],
    text: colors.slate[900],
  },
  outline: {
    bg: colors.white,
    bgPressed: colors.brand.softBg,
    border: colors.brand.accent,
    text: colors.brand.solid,
  },
  ghost: {
    bg: colors.transparent,
    bgPressed: colors.brand.softBg,
    border: colors.transparent,
    text: colors.brand.solid,
  },
  danger: {
    bg: colors.danger.solid,
    bgPressed: colors.danger.solidPressed,
    border: colors.danger.solid,
    text: colors.white,
  },
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  style,
  accessibilityLabel,
}: ButtonProps): React.ReactElement {
  const palette = VARIANT_PALETTES[variant];
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        size === 'md' ? styles.sizeMd : styles.sizeSm,
        fullWidth && styles.fullWidth,
        {
          backgroundColor: pressed && !isDisabled ? palette.bgPressed : palette.bg,
          borderColor:
            variant === 'primary' && pressed && !isDisabled
              ? colors.brand.solidPressed
              : palette.border,
        },
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.text} />
      ) : (
        <View style={styles.content}>
          {leftIcon ? <View style={styles.iconLeft}>{leftIcon}</View> : null}
          <Text
            numberOfLines={1}
            style={[
              size === 'md' ? typography.button : typography.buttonSm,
              { color: palette.text },
            ]}
          >
            {title}
          </Text>
          {rightIcon ? <View style={styles.iconRight}>{rightIcon}</View> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
  },
  sizeMd: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  sizeSm: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  fullWidth: {
    width: '100%',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLeft: {
    marginRight: spacing.sm,
  },
  iconRight: {
    marginLeft: spacing.sm,
  },
  disabled: {
    opacity: 0.5,
  },
});
