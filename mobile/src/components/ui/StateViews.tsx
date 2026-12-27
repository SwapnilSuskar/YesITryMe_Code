import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { AlertCircle, Inbox, RefreshCw, WifiOff } from 'lucide-react-native';

import { colors, radius, spacing, typography } from '../../theme/tokens';
import { Button } from './Button';

export interface LoadingStateProps {
  message?: string;
  style?: StyleProp<ViewStyle>;
}

export function LoadingState({
  message,
  style,
}: LoadingStateProps): React.ReactElement {
  return (
    <View style={[styles.centered, style]} accessibilityRole="progressbar">
      <ActivityIndicator size="large" color={colors.brand.solid} />
      {message ? <Text style={styles.loadingMessage}>{message}</Text> : null}
    </View>
  );
}

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  style,
}: EmptyStateProps): React.ReactElement {
  return (
    <View style={[styles.centered, style]}>
      <View style={styles.iconCircle}>
        {icon ?? <Inbox size={26} color={colors.slate[500]} strokeWidth={1.8} />}
      </View>
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.description}>{description}</Text> : null}
      {actionLabel && onAction ? (
        <Button
          title={actionLabel}
          onPress={onAction}
          variant="primary"
          size="sm"
          style={styles.actionButton}
        />
      ) : null}
    </View>
  );
}

export interface ErrorStateProps {
  title?: string;
  message?: string;
  retryLabel?: string;
  onRetry?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function ErrorState({
  title = 'Something went wrong',
  message = 'Please try again in a moment.',
  retryLabel = 'Retry',
  onRetry,
  style,
}: ErrorStateProps): React.ReactElement {
  return (
    <View style={[styles.centered, style]} accessibilityRole="alert">
      <View style={[styles.iconCircle, styles.errorIconCircle]}>
        <AlertCircle size={26} color={colors.danger.solid} strokeWidth={1.8} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.description}>{message}</Text> : null}
      {onRetry ? (
        <Button
          title={retryLabel}
          onPress={onRetry}
          variant="outline"
          size="sm"
          leftIcon={<RefreshCw size={16} color={colors.brand.solid} strokeWidth={2} />}
          style={styles.actionButton}
        />
      ) : null}
    </View>
  );
}

export interface OfflineBannerProps {
  message?: string;
  tone?: 'warning' | 'danger';
  style?: StyleProp<ViewStyle>;
}

export function OfflineBanner({
  message = 'No internet connection. Showing saved data where available.',
  tone = 'warning',
  style,
}: OfflineBannerProps): React.ReactElement {
  const palette = tone === 'danger' ? colors.danger : colors.warning;

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.offlineBanner,
        {
          backgroundColor: palette.bg,
          borderBottomColor: palette.border,
        },
        style,
      ]}
    >
      <WifiOff size={16} color={palette.text} strokeWidth={2} />
      <Text style={[styles.offlineText, { color: palette.text }]}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.xxxl,
  },
  loadingMessage: {
    ...typography.label,
    color: colors.text.secondary,
    marginTop: spacing.md,
    textAlign: 'center',
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: colors.slate[100],
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  errorIconCircle: {
    backgroundColor: colors.danger.bg,
    borderColor: colors.danger.border,
  },
  title: {
    ...typography.subheading,
    color: colors.text.primary,
    textAlign: 'center',
  },
  description: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
    marginTop: spacing.xs + 2,
    maxWidth: 320,
  },
  actionButton: {
    marginTop: spacing.lg,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  offlineText: {
    ...typography.caption,
    flex: 1,
  },
});
