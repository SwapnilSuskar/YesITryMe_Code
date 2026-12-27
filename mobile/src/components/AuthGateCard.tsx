import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Lock } from 'lucide-react-native';

import { Button, Card } from '@/components/ui';
import { colors, radius, spacing, typography } from '@/theme/tokens';

export interface AuthGateCardProps {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
}

export function AuthGateCard({
  title = 'Sign in to continue',
  description = 'This section shows your personal YesITryMe account details. Sign in or create an account to access it.',
  icon,
}: AuthGateCardProps): React.ReactElement {
  return (
    <Card style={styles.card}>
      <View style={styles.iconWrap}>
        {icon ?? <Lock size={24} color={colors.brand.solid} strokeWidth={2} />}
      </View>

      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>

      <View style={styles.actions}>
        <Button
          title="Sign In"
          variant="primary"
          fullWidth
          onPress={() => router.push('/(auth)/login')}
        />
        <Button
          title="Create Account"
          variant="outline"
          fullWidth
          onPress={() => router.push('/(auth)/signup')}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.xl,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  title: {
    ...typography.heading,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  description: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  actions: {
    width: '100%',
    gap: spacing.md,
  },
});
