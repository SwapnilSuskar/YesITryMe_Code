import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Mail,
} from 'lucide-react-native';

import { BrandLogo, Button, Card, Input, Screen } from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import * as authApi from '@/services/authApi';
import { useNetworkStore } from '@/store/useNetworkStore';
import { colors, fonts, radius, spacing, touchTarget, typography } from '@/theme/tokens';
import {
  forgotEmailSchema,
  forgotOtpSchema,
  forgotResetSchema,
  type ForgotEmailFormValues,
  type ForgotOtpFormValues,
  type ForgotResetFormValues,
} from '@/utils/validation';

type ResetStep = 1 | 2 | 3 | 4;

const RESEND_COOLDOWN_SECONDS = 30;

export default function ForgotPasswordScreen(): React.ReactElement {
  const isOffline = useNetworkStore((state) => state.isOffline);

  const [step, setStep] = useState<ResetStep>(1);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [copiedUserId, setCopiedUserId] = useState(false);

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const emailForm = useForm<ForgotEmailFormValues>({
    resolver: zodResolver(forgotEmailSchema),
    defaultValues: { email: '' },
  });

  const otpForm = useForm<ForgotOtpFormValues>({
    resolver: zodResolver(forgotOtpSchema),
    defaultValues: { otp: '' },
  });

  const resetForm = useForm<ForgotResetFormValues>({
    resolver: zodResolver(forgotResetSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [cooldown]);

  const handleSendOtp = async (values: ForgotEmailFormValues) => {
    if (loading) {
      return;
    }

    setErrorBanner(null);
    setSuccessBanner(null);

    if (isOffline) {
      setErrorBanner('You are offline. Connect to the internet to request a reset OTP.');
      return;
    }

    const trimmedEmail = values.email.trim();
    setLoading(true);
    try {
      const res = await authApi.sendForgotPasswordOtp(trimmedEmail);
      if (res.success) {
        setEmail(trimmedEmail);
        setOtp('');
        otpForm.reset({ otp: '' });
        setStep(2);
        setCooldown(RESEND_COOLDOWN_SECONDS);
        setSuccessBanner('OTP sent successfully! Please check your email.');
      } else {
        setErrorBanner(res.message || 'Failed to send OTP. Please try again.');
      }
    } catch (err) {
      const apiError = extractApiError(
        err,
        'Failed to send OTP. Please try again.'
      );
      setErrorBanner(apiError.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resending || loading || cooldown > 0 || !email) {
      return;
    }

    setErrorBanner(null);
    setSuccessBanner(null);

    if (isOffline) {
      setErrorBanner('You are offline. Connect to the internet to resend OTP.');
      return;
    }

    setResending(true);
    try {
      const res = await authApi.sendForgotPasswordOtp(email);
      if (res.success) {
        setCooldown(RESEND_COOLDOWN_SECONDS);
        setSuccessBanner('A new OTP has been sent to your email.');
      } else {
        setErrorBanner(res.message || 'Failed to resend OTP.');
      }
    } catch (err) {
      const apiError = extractApiError(err, 'Failed to resend OTP.');
      setErrorBanner(apiError.message);
    } finally {
      setResending(false);
    }
  };

  const handleContinueOtp = (values: ForgotOtpFormValues) => {
    setErrorBanner(null);
    setSuccessBanner(null);
    setOtp(values.otp.trim());
    setStep(3);
  };

  const handleResetPassword = async (values: ForgotResetFormValues) => {
    if (loading) {
      return;
    }

    setErrorBanner(null);
    setSuccessBanner(null);

    if (isOffline) {
      setErrorBanner('You are offline. Connect to the internet to reset your password.');
      return;
    }

    setLoading(true);
    try {
      const res = await authApi.resetPasswordWithOtp({
        email,
        otp,
        newPassword: values.newPassword,
      });

      if (res.success) {
        setResetUserId(res.userId ? res.userId.trim() : null);
        setCopiedUserId(false);
        setStep(4);
      } else {
        setErrorBanner(res.message || 'Failed to reset password. Please try again.');
      }
    } catch (err) {
      const apiError = extractApiError(
        err,
        'Failed to reset password. Please try again.'
      );
      setErrorBanner(apiError.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyUserId = async () => {
    if (!resetUserId) {
      return;
    }
    try {
      await Clipboard.setStringAsync(resetUserId);
      setCopiedUserId(true);
    } catch {
      setCopiedUserId(false);
    }
  };

  const handleGoToSignIn = () => {
    router.replace({
      pathname: '/(auth)/login',
      params: resetUserId ? { userId: resetUserId } : undefined,
    });
  };

  const heading =
    step === 1
      ? 'Forgot Password'
      : step === 2
        ? 'Enter OTP'
        : step === 3
          ? 'Set New Password'
          : 'Password Reset';

  const subtitle =
    step === 1
      ? 'Enter your registered email address to receive a password reset OTP.'
      : step === 2
        ? 'Enter the 6-digit OTP sent to your email address.'
        : step === 3
          ? 'Create a strong new password for your account.'
          : 'Use your User ID or registered mobile number with your new password.';

  return (
    <Screen
      scroll
      keyboardAvoiding
      offline={isOffline}
      offlineMessage="You are currently offline. Internet access is required to reset your password."
      edges={['bottom']}
      contentContainerStyle={styles.scrollContent}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <BrandLogo size={64} />
          <Text style={styles.title}>{heading}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
        </View>

        {step < 4 ? (
          <View style={styles.stepIndicatorRow} accessibilityLabel={`Step ${step} of 3`}>
            {[1, 2, 3].map((item) => (
              <View
                key={item}
                style={[
                  styles.stepDot,
                  item <= step ? styles.stepDotActive : styles.stepDotInactive,
                ]}
              />
            ))}
          </View>
        ) : null}

        <Card style={styles.card}>
          {errorBanner ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <AlertCircle size={18} color={colors.danger.text} strokeWidth={2} />
              <Text style={styles.errorBannerText}>{errorBanner}</Text>
            </View>
          ) : null}

          {successBanner && step < 4 ? (
            <View style={styles.successBanner} accessibilityRole="alert">
              <CheckCircle2 size={18} color={colors.success.text} strokeWidth={2} />
              <Text style={styles.successBannerText}>{successBanner}</Text>
            </View>
          ) : null}

          {step === 1 ? (
            <View style={styles.stepBody}>
              <Controller
                control={emailForm.control}
                name="email"
                render={({ field: { onChange, onBlur, value } }) => (
                  <Input
                    label="Email Address"
                    required
                    placeholder="Enter your registered email"
                    value={value}
                    onChangeText={(text) => {
                      onChange(text);
                      if (errorBanner) setErrorBanner(null);
                    }}
                    onBlur={onBlur}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    returnKeyType="done"
                    onSubmitEditing={() => {
                      void emailForm.handleSubmit(handleSendOtp)();
                    }}
                    editable={!loading}
                    error={emailForm.formState.errors.email?.message}
                    leftIcon={<Mail size={18} color={colors.slate[500]} strokeWidth={2} />}
                  />
                )}
              />

              <Button
                title="Send OTP"
                onPress={emailForm.handleSubmit(handleSendOtp)}
                loading={loading}
                disabled={loading || isOffline}
                fullWidth
                rightIcon={<ArrowRight size={18} color={colors.white} strokeWidth={2} />}
              />
            </View>
          ) : null}

          {step === 2 ? (
            <View style={styles.stepBody}>
              <Text style={styles.emailHint}>
                We sent a 6-digit OTP to{' '}
                <Text style={styles.emailHighlight}>{email}</Text>
              </Text>

              <Controller
                control={otpForm.control}
                name="otp"
                render={({ field: { onChange, onBlur, value } }) => (
                  <Input
                    label="6-Digit OTP"
                    required
                    placeholder="000000"
                    value={value}
                    onChangeText={(text) => {
                      const digits = text.replace(/\D/g, '').slice(0, 6);
                      onChange(digits);
                      if (errorBanner) setErrorBanner(null);
                    }}
                    onBlur={onBlur}
                    keyboardType="number-pad"
                    maxLength={6}
                    returnKeyType="done"
                    onSubmitEditing={() => {
                      void otpForm.handleSubmit(handleContinueOtp)();
                    }}
                    error={otpForm.formState.errors.otp?.message}
                    style={styles.otpInputText}
                  />
                )}
              />

              <View style={styles.buttonRow}>
                <Button
                  title="Back"
                  onPress={() => {
                    setErrorBanner(null);
                    setSuccessBanner(null);
                    setStep(1);
                  }}
                  variant="secondary"
                  style={styles.halfButton}
                  disabled={resending}
                />
                <Button
                  title="Continue"
                  onPress={otpForm.handleSubmit(handleContinueOtp)}
                  style={styles.halfButton}
                  rightIcon={<ArrowRight size={18} color={colors.white} strokeWidth={2} />}
                />
              </View>

              <Button
                title={
                  cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'
                }
                onPress={handleResendOtp}
                variant="ghost"
                loading={resending}
                disabled={resending || loading || cooldown > 0 || isOffline}
                fullWidth
              />
            </View>
          ) : null}

          {step === 3 ? (
            <View style={styles.stepBody}>
              <Controller
                control={resetForm.control}
                name="newPassword"
                render={({ field: { onChange, onBlur, value } }) => (
                  <Input
                    label="New Password"
                    required
                    placeholder="Minimum 6 characters"
                    value={value}
                    onChangeText={(text) => {
                      onChange(text);
                      if (errorBanner) setErrorBanner(null);
                    }}
                    onBlur={onBlur}
                    secureTextEntry={!showNewPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
                    editable={!loading}
                    error={resetForm.formState.errors.newPassword?.message}
                    leftIcon={<Lock size={18} color={colors.slate[500]} strokeWidth={2} />}
                    rightElement={
                      <Pressable
                        onPress={() => setShowNewPassword((prev) => !prev)}
                        accessibilityRole="button"
                        accessibilityLabel={
                          showNewPassword ? 'Hide new password' : 'Show new password'
                        }
                        style={styles.eyeButton}
                        hitSlop={4}
                      >
                        {showNewPassword ? (
                          <EyeOff size={20} color={colors.slate[500]} strokeWidth={2} />
                        ) : (
                          <Eye size={20} color={colors.slate[500]} strokeWidth={2} />
                        )}
                      </Pressable>
                    }
                  />
                )}
              />

              <Controller
                control={resetForm.control}
                name="confirmPassword"
                render={({ field: { onChange, onBlur, value } }) => (
                  <Input
                    label="Confirm New Password"
                    required
                    placeholder="Re-enter your new password"
                    value={value}
                    onChangeText={(text) => {
                      onChange(text);
                      if (errorBanner) setErrorBanner(null);
                    }}
                    onBlur={onBlur}
                    secureTextEntry={!showConfirmPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
                    returnKeyType="done"
                    onSubmitEditing={() => {
                      void resetForm.handleSubmit(handleResetPassword)();
                    }}
                    editable={!loading}
                    error={resetForm.formState.errors.confirmPassword?.message}
                    leftIcon={<Lock size={18} color={colors.slate[500]} strokeWidth={2} />}
                    rightElement={
                      <Pressable
                        onPress={() => setShowConfirmPassword((prev) => !prev)}
                        accessibilityRole="button"
                        accessibilityLabel={
                          showConfirmPassword
                            ? 'Hide confirm password'
                            : 'Show confirm password'
                        }
                        style={styles.eyeButton}
                        hitSlop={4}
                      >
                        {showConfirmPassword ? (
                          <EyeOff size={20} color={colors.slate[500]} strokeWidth={2} />
                        ) : (
                          <Eye size={20} color={colors.slate[500]} strokeWidth={2} />
                        )}
                      </Pressable>
                    }
                  />
                )}
              />

              <View style={styles.buttonRow}>
                <Button
                  title="Back"
                  onPress={() => {
                    setErrorBanner(null);
                    setSuccessBanner(null);
                    setStep(2);
                  }}
                  variant="secondary"
                  style={styles.halfButton}
                  disabled={loading}
                />
                <Button
                  title="Reset Password"
                  onPress={resetForm.handleSubmit(handleResetPassword)}
                  loading={loading}
                  disabled={loading || isOffline}
                  style={styles.halfButton}
                />
              </View>
            </View>
          ) : null}

          {step === 4 ? (
            <View style={styles.successState}>
              <View style={styles.successIconCircle}>
                <CheckCircle2 size={32} color={colors.success.solid} strokeWidth={2} />
              </View>

              <Text style={styles.successTitle}>Password Reset Successful!</Text>
              <Text style={styles.successDescription}>
                Your password has been updated. Sign in with your new password to continue.
              </Text>

              {resetUserId ? (
                <View style={styles.userIdBox}>
                  <Text style={styles.userIdLabel}>Your User ID</Text>
                  <Text style={styles.userIdValue} selectable>
                    {resetUserId}
                  </Text>
                  <Button
                    title={copiedUserId ? 'Copied!' : 'Copy User ID'}
                    onPress={handleCopyUserId}
                    variant={copiedUserId ? 'secondary' : 'outline'}
                    size="sm"
                    fullWidth
                    leftIcon={
                      copiedUserId ? (
                        <Check size={16} color={colors.success.text} strokeWidth={2.2} />
                      ) : (
                        <Copy size={16} color={colors.brand.solid} strokeWidth={2} />
                      )
                    }
                    style={styles.copyButton}
                  />
                </View>
              ) : null}

              <Button
                title="Go to Sign In"
                onPress={handleGoToSignIn}
                fullWidth
                rightIcon={<ArrowRight size={18} color={colors.white} strokeWidth={2} />}
              />
            </View>
          ) : null}
        </Card>

        {step < 4 ? (
          <View style={styles.footer}>
            <Pressable
              onPress={() => router.replace('/(auth)/login')}
              disabled={loading || resending}
              accessibilityRole="link"
              style={styles.backLink}
            >
              <ArrowLeft size={16} color={colors.brand.solid} strokeWidth={2.2} />
              <Text style={styles.backLinkText}>Back to Sign In</Text>
            </Pressable>
          </View>
        ) : null}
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
    marginBottom: spacing.lg,
  },
  title: {
    ...typography.title,
    color: colors.slate[900],
    marginTop: spacing.md,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.body,
    fontSize: 14,
    color: colors.text.secondary,
    marginTop: spacing.xs + 2,
    textAlign: 'center',
    maxWidth: 320,
  },
  stepIndicatorRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  stepDot: {
    height: 6,
    borderRadius: radius.full,
  },
  stepDotActive: {
    width: 28,
    backgroundColor: colors.brand.accent,
  },
  stepDotInactive: {
    width: 12,
    backgroundColor: colors.slate[200],
  },
  card: {
    padding: spacing.xl,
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
  successBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.success.bg,
    borderWidth: 1,
    borderColor: colors.success.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginBottom: spacing.lg,
  },
  successBannerText: {
    ...typography.caption,
    fontFamily: fonts.medium,
    color: colors.success.text,
    flex: 1,
  },
  stepBody: {
    gap: spacing.lg,
  },
  emailHint: {
    ...typography.body,
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  emailHighlight: {
    fontFamily: fonts.semiBold,
    color: colors.slate[900],
  },
  otpInputText: {
    fontFamily: fonts.semiBold,
    fontSize: 20,
    letterSpacing: 6,
    textAlign: 'center',
  },
  eyeButton: {
    minWidth: touchTarget - 4,
    minHeight: touchTarget - 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -spacing.sm,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  halfButton: {
    flex: 1,
  },
  successState: {
    alignItems: 'center',
    gap: spacing.md,
  },
  successIconCircle: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.success.bg,
    borderWidth: 1,
    borderColor: colors.success.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: {
    ...typography.heading,
    color: colors.slate[900],
    textAlign: 'center',
  },
  successDescription: {
    ...typography.body,
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
  },
  userIdBox: {
    width: '100%',
    backgroundColor: colors.slate[50],
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.xs,
    marginVertical: spacing.xs,
  },
  userIdLabel: {
    ...typography.caption,
    fontFamily: fonts.medium,
    color: colors.text.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  userIdValue: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.slate[900],
    letterSpacing: 1,
  },
  copyButton: {
    marginTop: spacing.sm,
  },
  footer: {
    marginTop: spacing.lg,
    alignItems: 'center',
  },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  backLinkText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brand.solid,
  },
});
