import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { colors, radius, shadows, spacing } from '../../theme/tokens';

export type CardVariant = 'default' | 'inset' | 'accent';

export interface CardProps extends ViewProps {
  padded?: boolean;
  variant?: CardVariant;
}

export function Card({
  padded = true,
  variant = 'default',
  style,
  children,
  ...rest
}: CardProps): React.ReactElement {
  return (
    <View
      style={[
        styles.base,
        variant === 'default' && styles.default,
        variant === 'inset' && styles.inset,
        variant === 'accent' && styles.accent,
        padded && styles.padded,
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  default: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    ...shadows.card,
  },
  inset: {
    backgroundColor: colors.surfaceInset,
    borderColor: colors.border,
    ...shadows.none,
  },
  accent: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.accent,
    ...shadows.subtle,
  },
  padded: {
    padding: spacing.lg,
  },
});
