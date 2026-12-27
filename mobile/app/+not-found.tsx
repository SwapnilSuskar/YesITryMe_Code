import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Compass, Home, ShoppingBag } from 'lucide-react-native';

import { BrandLogo, Button, Card, Screen } from '@/components/ui';
import {
  colors,
  fonts,
  radius,
  spacing,
  typography,
} from '@/theme/tokens';
import { tapLight } from '@/utils/haptics';

export default function NotFoundScreen(): React.ReactElement {
  const handleGoHome = (): void => {
    void tapLight();
    router.replace('/(tabs)');
  };

  const handleBrowseShop = (): void => {
    void tapLight();
    router.replace('/(tabs)/shop');
  };

  return (
    <Screen contentContainerStyle={styles.screenContent}>
      <Stack.Screen options={{ title: 'Not Found', headerShown: false }} />

      <View style={styles.brandRow}>
        <BrandLogo size={32} />
        <Text style={styles.brandName}>YesITryMe</Text>
      </View>

      <Card style={styles.card}>
        <View style={styles.iconWrap}>
          <Compass size={34} color={colors.brand.solid} strokeWidth={1.8} />
        </View>

        <Text style={styles.codeLabel}>404</Text>
        <Text style={styles.title}>Page not found</Text>
        <Text style={styles.description}>
          The link you followed may be outdated or the page is no longer
          available. Head back home or browse our shop instead.
        </Text>

        <View style={styles.actions}>
          <Button
            title="Go to Home"
            variant="primary"
            fullWidth
            leftIcon={<Home size={18} color={colors.white} strokeWidth={2} />}
            onPress={handleGoHome}
          />
          <Button
            title="Browse Shop"
            variant="outline"
            fullWidth
            leftIcon={
              <ShoppingBag size={18} color={colors.brand.solid} strokeWidth={2} />
            }
            onPress={handleBrowseShop}
          />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenContent: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.xl,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  brandName: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 24,
    color: colors.text.primary,
  },
  card: {
    alignItems: 'center',
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.xl,
  },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: radius.full,
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  codeLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: 1.5,
    color: colors.brand.softText,
    backgroundColor: colors.brand.softBg,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
    overflow: 'hidden',
  },
  title: {
    ...typography.title,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  description: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
    maxWidth: 300,
    marginBottom: spacing.xxl,
  },
  actions: {
    width: '100%',
    gap: spacing.md,
  },
});
