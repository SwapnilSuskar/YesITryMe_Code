import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { colors, fonts, radius, spacing, touchTarget, typography } from '../../theme/tokens';

export interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  required?: boolean;
  leftIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

export type TextInputRef = React.ComponentRef<typeof TextInput>;

export const Input = React.forwardRef<TextInputRef, InputProps>(function Input(
  {
    label,
    error,
    helperText,
    required = false,
    leftIcon,
    rightElement,
    containerStyle,
    style,
    editable = true,
    onFocus,
    onBlur,
    placeholderTextColor = colors.slate[400],
    ...rest
  },
  ref,
) {
  const [focused, setFocused] = useState(false);

  const handleFocus: NonNullable<TextInputProps['onFocus']> = (e) => {
    setFocused(true);
    onFocus?.(e);
  };

  const handleBlur: NonNullable<TextInputProps['onBlur']> = (e) => {
    setFocused(false);
    onBlur?.(e);
  };

  const hasError = Boolean(error);
  const borderColor = hasError
    ? colors.danger.solid
    : focused
      ? colors.brand.accent
      : colors.border;

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <Text style={styles.label}>
          {label}
          {required ? <Text style={styles.required}> *</Text> : null}
        </Text>
      ) : null}

      <View
        style={[
          styles.field,
          { borderColor },
          !editable && styles.fieldDisabled,
        ]}
      >
        {leftIcon ? <View style={styles.leftIcon}>{leftIcon}</View> : null}

        <TextInput
          ref={ref}
          editable={editable}
          placeholderTextColor={placeholderTextColor}
          onFocus={handleFocus}
          onBlur={handleBlur}
          style={[
            styles.input,
            !editable && styles.inputDisabled,
            style,
          ]}
          {...rest}
        />

        {rightElement ? <View style={styles.rightElement}>{rightElement}</View> : null}
      </View>

      {hasError ? (
        <Text style={styles.errorText} accessibilityRole="alert">
          {error}
        </Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  label: {
    ...typography.label,
    color: colors.slate[700],
    marginBottom: spacing.xs + 2,
  },
  required: {
    color: colors.danger.solid,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.md,
  },
  fieldDisabled: {
    backgroundColor: colors.slate[100],
  },
  leftIcon: {
    marginRight: spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rightElement: {
    marginLeft: spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    minHeight: touchTarget - 2,
    paddingVertical: spacing.sm,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text.primary,
  },
  inputDisabled: {
    color: colors.slate[500],
  },
  errorText: {
    ...typography.caption,
    color: colors.danger.solid,
    marginTop: spacing.xs,
  },
  helperText: {
    ...typography.caption,
    color: colors.text.muted,
    marginTop: spacing.xs,
  },
});
