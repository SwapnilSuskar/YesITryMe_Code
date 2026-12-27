import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, User } from 'lucide-react-native';

import { BrandLogo, Button, Card, Input, Screen } from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import * as authApi from '@/services/authApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import { colors, fonts, radius, spacing, touchTarget, typography } from '@/theme/tokens';
import { buildLoginPayload, loginSchema, type LoginFormValues } from '@/utils/validation';

export default function LoginScreen(): React.ReactElement {
  const params = useLocalSearchParams<{ userId?: string }>();
  const initialUserId =
    typeof params.userId === 'string' ? params.userId.trim() : '';

  const setSession = useAuthStore((state) => state.setSession);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      identifier: initialUserId,
      password: '',
    },
  });

  useEffect(() => {
    if (initialUserId) {
      setValue('identifier', initialUserId);
    }
  }, [initialUserId, setValue]);

  const onSubmit = async (values: LoginFormValues) => {
    if (submitting) {
      return;
    }

    setFormError(null);

    if (isOffline) {
      setFormError('You are offline. Please connect to the internet to sign in.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = buildLoginPayload(values.identifier, values.password);
      const response = await authApi.login(payload);

      if (!response?.token || !response?.user) {
        setFormError('Unexpected response from server. Please try again.');
        return;
      }

      await setSession(response.token, response.user);
      router.replace('/(tabs)');
    } catch (err) {
      const apiError = extractApiError(
        err,
        'Unable to sign in. Please check your credentials and try again.'
      );
      setFormError(apiError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen
      scroll
      keyboardAvoiding
      offline={isOffline}
      offlineMessage="You are currently offline. Internet access is required to sign in."
      edges={['bottom']}
      contentContainerStyle={styles.scrollContent}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <BrandLogo size={76} />
          <Text style={styles.title}>Sign in to your account</Text>
          <Text style={styles.subtitle}>
            Enter your User ID or 10-digit mobile number to continue.
          </Text>
        </View>

        <Card style={styles.card}>
          {isOffline ? (
            <View style={styles.offlineAlert} accessibilityRole="alert">
              <AlertCircle size={18} color={colors.warning.text} strokeWidth={2} />
              <Text style={styles.offlineAlertText}>
                No internet connection detected. Reconnect to sign in.
              </Text>
            </View>
          ) : null}

          {formError ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <AlertCircle size={18} color={colors.danger.text} strokeWidth={2} />
              <Text style={styles.errorBannerText}>{formError}</Text>
            </View>
          ) : null}

          <View style={styles.formFields}>
            <Controller
              control={control}
              name="identifier"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="User ID or Mobile Number"
                  required
                  placeholder="e.g. YITM00000123 or 9876543210"
                  value={value}
                  onChangeText={(text) => {
                    onChange(text);
                    if (formError) setFormError(null);
                  }}
                  onBlur={onBlur}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  returnKeyType="next"
                  editable={!submitting}
                  error={errors.identifier?.message}
                  leftIcon={
                    <User size={18} color={colors.slate[500]} strokeWidth={2} />
                  }
                />
              )}
            />

            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Password"
                  required
                  placeholder="Enter your password"
                  value={value}
                  onChangeText={(text) => {
                    onChange(text);
                    if (formError) setFormError(null);
                  }}
                  onBlur={onBlur}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="password"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleSubmit(onSubmit)();
                  }}
                  editable={!submitting}
                  error={errors.password?.message}
                  leftIcon={
                    <Lock size={18} color={colors.slate[500]} strokeWidth={2} />
                  }
                  rightElement={
                    <Pressable
                      onPress={() => setShowPassword((prev) => !prev)}
                      accessibilityRole="button"
                      accessibilityLabel={
                        showPassword ? 'Hide password' : 'Show password'
                      }
                      style={styles.eyeButton}
                      hitSlop={4}
                    >
                      {showPassword ? (
                        <EyeOff size={20} color={colors.slate[500]} strokeWidth={2} />
                      ) : (
                        <Eye size={20} color={colors.slate[500]} strokeWidth={2} />
                      )}
                    </Pressable>
                  }
                />
              )}
            />
          </View>

          <View style={styles.forgotRow}>
            <Pressable
              onPress={() => router.push('/(auth)/forgot-password')}
              disabled={submitting}
              accessibilityRole="link"
              style={styles.linkTouchTarget}
            >
              <Text style={styles.brandLinkText}>Forgot password?</Text>
            </Pressable>
          </View>

          <Button
            title="Sign In"
            onPress={handleSubmit(onSubmit)}
            loading={submitting}
            disabled={submitting || isOffline}
            fullWidth
            rightIcon={<ArrowRight size={18} color={colors.white} strokeWidth={2} />}
          />
        </Card>

        <View style={styles.footer}>
          <Pressable
            onPress={() => router.push('/(auth)/signup')}
            disabled={submitting}
            accessibilityRole="link"
            style={styles.footerAction}
          >
            <Text style={styles.footerMutedText}>
              New to YesITryMe?{' '}
              <Text style={styles.brandLinkText}>Create a new account</Text>
            </Text>
          </Pressable>

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or</Text>
            <View style={styles.dividerLine} />
          </View>

          <Button
            title="Continue browsing as guest"
            onPress={() => router.replace('/(tabs)')}
            variant="ghost"
            fullWidth
            disabled={submitting}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xxl,
    justifyContent: 'center',
  },
  container: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing.xxl,
  },
  title: {
    ...typography.title,
    color: colors.slate[900],
    marginTop: spacing.md,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.body,
    color: colors.text.secondary,
    marginTop: spacing.xs + 2,
    textAlign: 'center',
    maxWidth: 320,
  },
  card: {
    padding: spacing.xl,
  },
  offlineAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.warning.bg,
    borderWidth: 1,
    borderColor: colors.warning.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginBottom: spacing.lg,
  },
  offlineAlertText: {
    ...typography.caption,
    fontFamily: fonts.medium,
    color: colors.warning.text,
    flex: 1,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.danger.bg,
    borderWidth: 1,
    borderColor: colors.danger.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginBottom: spacing.lg,
  },
  errorBannerText: {
    ...typography.caption,
    fontFamily: fonts.medium,
    color: colors.danger.text,
    flex: 1,
  },
  formFields: {
    gap: spacing.lg,
  },
  eyeButton: {
    minWidth: touchTarget - 4,
    minHeight: touchTarget - 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -spacing.sm,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  linkTouchTarget: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  brandLinkText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brand.solid,
  },
  footer: {
    marginTop: spacing.xl,
    alignItems: 'center',
    gap: spacing.xs,
  },
  footerAction: {
    minHeight: touchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  footerMutedText: {
    ...typography.body,
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginVertical: spacing.xs,
    gap: spacing.md,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    ...typography.caption,
    color: colors.text.muted,
    textTransform: 'uppercase',
  },
});
