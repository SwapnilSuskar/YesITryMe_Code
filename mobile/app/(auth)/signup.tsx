import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Info,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react-native';

import { Badge, BrandLogo, Button, Card, Input, Screen } from '@/components/ui';
import { extractApiError } from '@/services/apiClient';
import * as authApi from '@/services/authApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import { colors, fonts, radius, shadows, spacing, touchTarget, typography } from '@/theme/tokens';
import { isValidIndianMobile, normalizeMobile } from '@/utils/format';
import { signupSchema, type SignupFormValues } from '@/utils/validation';

type SponsorLookupType = 'id' | 'mobile';

interface ValidatedSponsor {
  sponsorId: string;
  sponsorName: string;
  sponsorMobile?: string;
}

export default function SignupScreen(): React.ReactElement {
  const params = useLocalSearchParams<{ referrer_code?: string }>();
  const pendingReferralCode = useAuthStore((state) => state.pendingReferralCode);
  const setPendingReferralCode = useAuthStore((state) => state.setPendingReferralCode);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const paramReferralCode =
    typeof params.referrer_code === 'string' ? params.referrer_code.trim() : '';

  // Sponsor lookup state
  const [lookupType, setLookupType] = useState<SponsorLookupType>('id');
  const [lookupValue, setLookupValue] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [referralLoading, setReferralLoading] = useState(false);
  const [referralError, setReferralError] = useState<string | null>(null);
  const [validatedSponsor, setValidatedSponsor] = useState<ValidatedSponsor | null>(null);
  const lastFetchedReferralRef = useRef<string | null>(null);

  // OTP state
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpInfoMessage, setOtpInfoMessage] = useState<string | null>(null);
  const [displayedOtp, setDisplayedOtp] = useState<string | null>(null);

  // Password visibility
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Submit & success modal state
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdUserId, setCreatedUserId] = useState<string | null>(null);
  const [copiedUserId, setCopiedUserId] = useState(false);

  const sponsorValidated = validatedSponsor !== null;
  const formLocked = !sponsorValidated;

  const {
    control,
    handleSubmit,
    getValues,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      sponsorId: '',
      sponsorName: '',
      firstName: '',
      lastName: '',
      mobile: '',
      otp: '',
      address: '',
      state: '',
      city: '',
      email: '',
      password: '',
      confirmPassword: '',
      agreeToTerms: false,
    },
  });

  const watchedOtp = useWatch({ control, name: 'otp' });

  const applyValidatedSponsor = useCallback(
    (sponsor: ValidatedSponsor) => {
      setValidatedSponsor(sponsor);
      setValue('sponsorId', sponsor.sponsorId, { shouldValidate: true });
      setValue('sponsorName', sponsor.sponsorName, { shouldValidate: true });
      clearErrors(['sponsorId', 'sponsorName']);
      setLookupError(null);
      setReferralError(null);
    },
    [clearErrors, setValue]
  );

  // Auto-resolve referral code from route param or stored pendingReferralCode
  useEffect(() => {
    const code = paramReferralCode || (pendingReferralCode?.trim() ?? '');
    if (!code || lastFetchedReferralRef.current === code) {
      return;
    }

    let active = true;

    const fetchReferralSponsor = async () => {
      if (isOffline) {
        if (active) {
          setReferralError(
            'Unable to verify your referral link while offline. Reconnect and try again.'
          );
        }
        return;
      }

      lastFetchedReferralRef.current = code;
      setReferralLoading(true);
      setReferralError(null);
      setLookupError(null);

      try {
        const res = await authApi.getSponsorByReferralCode(code);
        if (!active) return;

        if (res.success && res.sponsorInfo) {
          applyValidatedSponsor({
            sponsorId: res.sponsorInfo.sponsorId,
            sponsorName: res.sponsorInfo.sponsorName,
            sponsorMobile: res.sponsorInfo.sponsorMobile,
          });
          setPendingReferralCode(null);
        } else {
          setReferralError(
            res.message || 'Invalid referral code. You can look up a sponsor manually below.'
          );
        }
      } catch (err) {
        if (!active) return;
        const apiError = extractApiError(
          err,
          'Could not verify referral code. You can look up a sponsor manually below.'
        );
        setReferralError(apiError.message);
      } finally {
        if (active) {
          setReferralLoading(false);
        }
      }
    };

    void fetchReferralSponsor();

    return () => {
      active = false;
    };
  }, [applyValidatedSponsor, isOffline, paramReferralCode, pendingReferralCode, setPendingReferralCode]);

  const resetOtpState = useCallback(() => {
    setOtpSent(false);
    setOtpVerified(false);
    setOtpError(null);
    setOtpInfoMessage(null);
    setDisplayedOtp(null);
    setValue('otp', '');
    clearErrors('otp');
  }, [clearErrors, setValue]);

  const handleChangeSponsor = () => {
    setValidatedSponsor(null);
    setLookupError(null);
    setReferralError(null);
    setLookupValue('');
    setValue('sponsorId', '');
    setValue('sponsorName', '');
    setPendingReferralCode(null);
  };

  const handleValidateSponsor = async () => {
    if (lookupLoading || referralLoading) {
      return;
    }

    setLookupError(null);
    setReferralError(null);

    if (isOffline) {
      setLookupError('You are offline. Connect to the internet to validate your sponsor.');
      return;
    }

    const trimmed = lookupValue.trim();
    if (lookupType === 'id') {
      if (!trimmed) {
        setLookupError('Please enter a Sponsor ID.');
        return;
      }
    } else {
      const normalized = normalizeMobile(trimmed);
      if (!isValidIndianMobile(normalized)) {
        setLookupError('Please enter a valid 10-digit mobile number.');
        return;
      }
    }

    setLookupLoading(true);
    try {
      const response =
        lookupType === 'id'
          ? await authApi.lookupSponsorById(trimmed)
          : await authApi.lookupSponsorByMobile(normalizeMobile(trimmed));

      if (response.success && response.sponsor) {
        const sponsor = response.sponsor;
        const fullName = `${sponsor.firstName} ${sponsor.lastName}`.trim();
        applyValidatedSponsor({
          sponsorId: sponsor.userId,
          sponsorName: fullName,
          sponsorMobile: sponsor.mobile,
        });
      } else {
        setLookupError(
          response.message || 'Sponsor not found. Please check the details and try again.'
        );
      }
    } catch (err) {
      const apiError = extractApiError(
        err,
        'Sponsor not found. Please check the details and try again.'
      );
      setLookupError(apiError.message);
    } finally {
      setLookupLoading(false);
    }
  };

  const handleGenerateOtp = async () => {
    if (otpSending || formLocked) {
      return;
    }

    setOtpError(null);
    setOtpInfoMessage(null);
    setDisplayedOtp(null);
    setOtpVerified(false);
    setValue('otp', '');
    clearErrors(['mobile', 'otp']);

    if (isOffline) {
      setOtpError('You are offline. Connect to the internet to request an OTP.');
      return;
    }

    const normalized = normalizeMobile(getValues('mobile'));
    if (!isValidIndianMobile(normalized)) {
      setError('mobile', {
        type: 'manual',
        message: 'Enter a valid 10-digit mobile number to generate OTP',
      });
      return;
    }

    if (normalized !== getValues('mobile')) {
      setValue('mobile', normalized, { shouldValidate: true });
    }

    setOtpSending(true);
    try {
      const checkRes = await authApi.checkMobile(normalized);
      if (checkRes.exists) {
        setError('mobile', {
          type: 'manual',
          message: 'Mobile number already exists',
        });
        return;
      }

      const sendRes = await authApi.sendSignupOtp(normalized);
      setOtpSent(true);

      if (sendRes.otp) {
        setDisplayedOtp(String(sendRes.otp));
        setOtpInfoMessage('OTP generated successfully. Enter it below to verify your number.');
      } else {
        setDisplayedOtp(null);
        setOtpInfoMessage('OTP sent to your mobile number.');
      }
    } catch (err) {
      const apiError = extractApiError(err, 'Failed to send OTP. Please try again.');
      setOtpError(apiError.message);
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otpVerifying || formLocked || otpVerified) {
      return;
    }

    setOtpError(null);
    clearErrors('otp');

    if (isOffline) {
      setOtpError('You are offline. Connect to the internet to verify OTP.');
      return;
    }

    const mobile = normalizeMobile(getValues('mobile'));
    const otp = getValues('otp').trim();

    if (!/^\d{6}$/.test(otp)) {
      setError('otp', {
        type: 'manual',
        message: 'Please enter a valid 6-digit OTP',
      });
      return;
    }

    setOtpVerifying(true);
    try {
      const res = await authApi.verifySignupOtp(mobile, otp);
      if (res.success) {
        setOtpVerified(true);
        setDisplayedOtp(null);
        setOtpInfoMessage('OTP verified successfully! You can now create your account.');
        setOtpError(null);
      } else {
        setOtpError(res.message || 'Invalid OTP. Please try again.');
      }
    } catch (err) {
      const apiError = extractApiError(err, 'Invalid OTP. Please try again.');
      setOtpError(apiError.message);
    } finally {
      setOtpVerifying(false);
    }
  };

  const onSubmit = async (values: SignupFormValues) => {
    if (submitting) {
      return;
    }

    setFormError(null);

    if (isOffline) {
      setFormError('You are offline. Please connect to the internet to create your account.');
      return;
    }

    if (!sponsorValidated) {
      setFormError('Please validate your sponsor before creating your account.');
      return;
    }

    if (!otpVerified) {
      setError('otp', {
        type: 'manual',
        message: 'Please verify your OTP before creating your account',
      });
      setFormError('Please verify your mobile OTP before creating your account.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authApi.signup({
        sponsorId: values.sponsorId.trim(),
        sponsorName: values.sponsorName.trim(),
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        mobile: normalizeMobile(values.mobile),
        address: values.address.trim(),
        state: values.state.trim(),
        city: values.city.trim(),
        email: values.email.trim(),
        password: values.password,
        otp: values.otp.trim(),
        agreeToTerms: true,
      });

      const newUserId = res.credentials?.userId || res.user?.userId || '';
      setCopiedUserId(false);
      setCreatedUserId(newUserId);
    } catch (err) {
      const apiError = extractApiError(
        err,
        'Could not create your account. Please review your details and try again.'
      );
      setFormError(apiError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyUserId = async () => {
    if (!createdUserId) {
      return;
    }
    try {
      await Clipboard.setStringAsync(createdUserId);
      setCopiedUserId(true);
    } catch {
      setCopiedUserId(false);
    }
  };

  const handleGoToLogin = () => {
    const targetUserId = createdUserId;
    setCreatedUserId(null);
    router.replace({
      pathname: '/(auth)/login',
      params: targetUserId ? { userId: targetUserId } : undefined,
    });
  };

  const submitButtonTitle = !sponsorValidated
    ? 'Validate Sponsor First'
    : !otpVerified
      ? 'Verify OTP First'
      : 'Create Account';

  return (
    <Screen
      scroll
      keyboardAvoiding
      offline={isOffline}
      offlineMessage="You are currently offline. Internet access is required to create an account."
      edges={['bottom']}
      contentContainerStyle={styles.scrollContent}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <BrandLogo size={64} />
          <Text style={styles.title}>Create your account</Text>
          <Text style={styles.subtitle}>
            Verify your sponsor first, then complete your details to register.
          </Text>
        </View>

        {/* Sponsor Lookup Card */}
        <Card style={styles.card}>
          <View style={styles.sectionHeader}>
            <UserCheck size={20} color={colors.brand.solid} strokeWidth={2} />
            <Text style={styles.sectionTitle}>Sponsor Information</Text>
          </View>

          {referralLoading ? (
            <View style={styles.infoBox}>
              <ActivityIndicator size="small" color={colors.info.text} />
              <Text style={styles.infoBoxText}>Loading sponsor information...</Text>
            </View>
          ) : null}

          {referralError && !sponsorValidated ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <AlertCircle size={18} color={colors.danger.text} strokeWidth={2} />
              <Text style={styles.errorBoxText}>{referralError}</Text>
            </View>
          ) : null}

          {validatedSponsor ? (
            <View style={styles.sponsorValidatedBox}>
              <View style={styles.sponsorValidatedHeader}>
                <Badge label="Verified Sponsor" tone="success" />
                <Pressable
                  onPress={handleChangeSponsor}
                  disabled={submitting}
                  accessibilityRole="button"
                  style={styles.changeSponsorButton}
                >
                  <Text style={styles.changeSponsorText}>Change Sponsor</Text>
                </Pressable>
              </View>
              <Text style={styles.sponsorNameText}>{validatedSponsor.sponsorName}</Text>
              <Text style={styles.sponsorMetaText}>
                Sponsor ID: {validatedSponsor.sponsorId}
              </Text>
              {validatedSponsor.sponsorMobile ? (
                <Text style={styles.sponsorMetaText}>
                  Mobile: {validatedSponsor.sponsorMobile}
                </Text>
              ) : null}
            </View>
          ) : (
            <View style={styles.lookupBody}>
              <View style={styles.chipRow}>
                <Pressable
                  onPress={() => {
                    setLookupType('id');
                    setLookupValue('');
                    setLookupError(null);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: lookupType === 'id' }}
                  style={[
                    styles.chip,
                    lookupType === 'id' ? styles.chipActive : styles.chipInactive,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      lookupType === 'id' ? styles.chipTextActive : styles.chipTextInactive,
                    ]}
                  >
                    By Sponsor ID
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setLookupType('mobile');
                    setLookupValue('');
                    setLookupError(null);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: lookupType === 'mobile' }}
                  style={[
                    styles.chip,
                    lookupType === 'mobile' ? styles.chipActive : styles.chipInactive,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      lookupType === 'mobile' ? styles.chipTextActive : styles.chipTextInactive,
                    ]}
                  >
                    By Mobile
                  </Text>
                </Pressable>
              </View>

              <Input
                label={lookupType === 'id' ? 'Sponsor ID' : 'Sponsor Mobile Number'}
                required
                placeholder={
                  lookupType === 'id'
                    ? 'Enter Sponsor ID (e.g. YITM00000001)'
                    : 'Enter 10-digit mobile number'
                }
                value={lookupValue}
                onChangeText={(text) => {
                  const nextValue =
                    lookupType === 'mobile' ? normalizeMobile(text) : text;
                  setLookupValue(nextValue);
                  if (lookupError) setLookupError(null);
                }}
                keyboardType={lookupType === 'mobile' ? 'number-pad' : 'default'}
                maxLength={lookupType === 'mobile' ? 16 : undefined}
                autoCapitalize={lookupType === 'id' ? 'characters' : 'none'}
                autoCorrect={false}
                editable={!lookupLoading && !referralLoading}
                leftIcon={
                  lookupType === 'id' ? (
                    <User size={18} color={colors.slate[500]} strokeWidth={2} />
                  ) : (
                    <Phone size={18} color={colors.slate[500]} strokeWidth={2} />
                  )
                }
              />

              {lookupError ? (
                <View style={styles.errorBox} accessibilityRole="alert">
                  <AlertCircle size={18} color={colors.danger.text} strokeWidth={2} />
                  <Text style={styles.errorBoxText}>{lookupError}</Text>
                </View>
              ) : null}

              <Button
                title="Validate Sponsor"
                onPress={handleValidateSponsor}
                loading={lookupLoading}
                disabled={lookupLoading || referralLoading || isOffline}
                fullWidth
              />
            </View>
          )}
        </Card>

        {/* Registration Form Card */}
        <Card style={[styles.card, formLocked && styles.cardLocked]}>
          {formLocked ? (
            <View style={styles.lockNotice}>
              <ShieldCheck size={18} color={colors.warning.text} strokeWidth={2} />
              <Text style={styles.lockNoticeText}>
                Validate a sponsor above to unlock the registration form.
              </Text>
            </View>
          ) : null}

          {formError ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <AlertCircle size={18} color={colors.danger.text} strokeWidth={2} />
              <Text style={styles.errorBoxText}>{formError}</Text>
            </View>
          ) : null}

          <View style={styles.formFields}>
            {/* Name Row */}
            <View style={styles.rowTwoCol}>
              <View style={styles.col}>
                <Controller
                  control={control}
                  name="firstName"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <Input
                      label="First Name"
                      required
                      placeholder="First name"
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      autoCapitalize="words"
                      autoComplete="name-given"
                      editable={!formLocked && !submitting}
                      error={errors.firstName?.message}
                    />
                  )}
                />
              </View>
              <View style={styles.col}>
                <Controller
                  control={control}
                  name="lastName"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <Input
                      label="Last Name"
                      required
                      placeholder="Last name"
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      autoCapitalize="words"
                      autoComplete="name-family"
                      editable={!formLocked && !submitting}
                      error={errors.lastName?.message}
                    />
                  )}
                />
              </View>
            </View>

            {/* Mobile + Generate OTP */}
            <View style={styles.otpGroup}>
              <Controller
                control={control}
                name="mobile"
                render={({ field: { onChange, onBlur, value } }) => (
                  <Input
                    label="Mobile Number"
                    required
                    placeholder="10-digit mobile number"
                    value={value}
                    onChangeText={(text) => {
                      const normalized = normalizeMobile(text);
                      onChange(normalized);
                      if (otpSent || otpVerified || otpError || displayedOtp) {
                        resetOtpState();
                      }
                    }}
                    onBlur={onBlur}
                    keyboardType="number-pad"
                    maxLength={16}
                    editable={!formLocked && !submitting}
                    error={errors.mobile?.message}
                    leftIcon={
                      <Phone size={18} color={colors.slate[500]} strokeWidth={2} />
                    }
                  />
                )}
              />

              <Button
                title={otpSent ? 'Regenerate OTP' : 'Generate OTP'}
                onPress={handleGenerateOtp}
                variant={otpSent ? 'outline' : 'primary'}
                loading={otpSending}
                disabled={formLocked || otpSending || submitting || isOffline}
                fullWidth
              />

              {otpError ? (
                <View style={styles.errorBox} accessibilityRole="alert">
                  <AlertCircle size={18} color={colors.danger.text} strokeWidth={2} />
                  <Text style={styles.errorBoxText}>{otpError}</Text>
                </View>
              ) : null}

              {otpInfoMessage ? (
                <View
                  style={otpVerified ? styles.successBox : styles.infoBox}
                  accessibilityRole="alert"
                >
                  {otpVerified ? (
                    <CheckCircle2 size={18} color={colors.success.text} strokeWidth={2} />
                  ) : (
                    <Info size={18} color={colors.info.text} strokeWidth={2} />
                  )}
                  <Text
                    style={otpVerified ? styles.successBoxText : styles.infoBoxText}
                  >
                    {otpInfoMessage}
                  </Text>
                </View>
              ) : null}

              {displayedOtp && !otpVerified ? (
                <View style={styles.otpDisplayBox}>
                  <Text style={styles.otpDisplayLabel}>Your verification OTP</Text>
                  <Text style={styles.otpDisplayCode}>{displayedOtp}</Text>
                  <Text style={styles.otpDisplayHint}>
                    Enter this 6-digit OTP below to verify your mobile number.
                  </Text>
                </View>
              ) : null}

              {otpSent ? (
                <View style={styles.otpVerifyBlock}>
                  <View style={styles.otpLabelRow}>
                    <Text style={styles.inlineLabel}>
                      Enter 6-Digit OTP <Text style={styles.requiredMark}>*</Text>
                    </Text>
                    {otpVerified ? <Badge label="Verified" tone="success" /> : null}
                  </View>

                  <Controller
                    control={control}
                    name="otp"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <Input
                        placeholder="000000"
                        value={value}
                        onChangeText={(text) => {
                          const digits = text.replace(/\D/g, '').slice(0, 6);
                          onChange(digits);
                          if (otpError) setOtpError(null);
                        }}
                        onBlur={onBlur}
                        keyboardType="number-pad"
                        maxLength={6}
                        editable={!formLocked && !otpVerified && !submitting}
                        error={errors.otp?.message}
                        style={styles.otpInputText}
                      />
                    )}
                  />

                  <Button
                    title={otpVerified ? 'OTP Verified' : 'Verify OTP'}
                    onPress={handleVerifyOtp}
                    variant={otpVerified ? 'secondary' : 'primary'}
                    loading={otpVerifying}
                    disabled={
                      formLocked ||
                      otpVerified ||
                      otpVerifying ||
                      submitting ||
                      isOffline ||
                      watchedOtp.trim().length !== 6
                    }
                    fullWidth
                    leftIcon={
                      otpVerified ? (
                        <CheckCircle2 size={18} color={colors.success.text} strokeWidth={2} />
                      ) : undefined
                    }
                  />
                </View>
              ) : null}
            </View>

            {/* Passwords */}
            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Password"
                  required
                  placeholder="Minimum 6 characters"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  editable={!formLocked && !submitting}
                  error={errors.password?.message}
                  leftIcon={<Lock size={18} color={colors.slate[500]} strokeWidth={2} />}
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

            <Controller
              control={control}
              name="confirmPassword"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Confirm Password"
                  required
                  placeholder="Re-enter your password"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  editable={!formLocked && !submitting}
                  error={errors.confirmPassword?.message}
                  leftIcon={<Lock size={18} color={colors.slate[500]} strokeWidth={2} />}
                  rightElement={
                    <Pressable
                      onPress={() => setShowConfirmPassword((prev) => !prev)}
                      accessibilityRole="button"
                      accessibilityLabel={
                        showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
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

            {/* Address */}
            <Controller
              control={control}
              name="address"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Address"
                  required
                  placeholder="House no., street, locality"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  autoCapitalize="sentences"
                  editable={!formLocked && !submitting}
                  error={errors.address?.message}
                  leftIcon={<MapPin size={18} color={colors.slate[500]} strokeWidth={2} />}
                />
              )}
            />

            {/* State & City */}
            <View style={styles.rowTwoCol}>
              <View style={styles.col}>
                <Controller
                  control={control}
                  name="state"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <Input
                      label="State"
                      required
                      placeholder="State"
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      autoCapitalize="words"
                      editable={!formLocked && !submitting}
                      error={errors.state?.message}
                    />
                  )}
                />
              </View>
              <View style={styles.col}>
                <Controller
                  control={control}
                  name="city"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <Input
                      label="City"
                      required
                      placeholder="City"
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      autoCapitalize="words"
                      editable={!formLocked && !submitting}
                      error={errors.city?.message}
                    />
                  )}
                />
              </View>
            </View>

            {/* Email */}
            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Email Address"
                  required
                  placeholder="you@example.com"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  editable={!formLocked && !submitting}
                  error={errors.email?.message}
                  leftIcon={<Mail size={18} color={colors.slate[500]} strokeWidth={2} />}
                />
              )}
            />

            {/* Terms Agreement */}
            <Controller
              control={control}
              name="agreeToTerms"
              render={({ field: { onChange, value } }) => (
                <View>
                  <Pressable
                    onPress={() => {
                      if (!formLocked && !submitting) {
                        onChange(!value);
                      }
                    }}
                    disabled={formLocked || submitting}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: value, disabled: formLocked || submitting }}
                    style={[styles.checkboxRow, formLocked && styles.checkboxDisabled]}
                  >
                    <View style={[styles.checkbox, value && styles.checkboxChecked]}>
                      {value ? (
                        <Check size={14} color={colors.white} strokeWidth={3} />
                      ) : null}
                    </View>
                    <Text style={styles.checkboxLabel}>
                      I agree to the{' '}
                      <Text
                        style={styles.checkboxHighlight}
                        accessibilityRole="link"
                        onPress={() => {
                          router.push('/info/terms' as Href);
                        }}
                      >
                        Terms and Conditions
                      </Text>
                    </Text>
                  </Pressable>
                  {errors.agreeToTerms?.message ? (
                    <Text style={styles.fieldErrorText} accessibilityRole="alert">
                      {errors.agreeToTerms.message}
                    </Text>
                  ) : null}
                </View>
              )}
            />

            <Button
              title={submitButtonTitle}
              onPress={handleSubmit(onSubmit)}
              loading={submitting}
              disabled={formLocked || !otpVerified || submitting || isOffline}
              fullWidth
              rightIcon={
                sponsorValidated && otpVerified ? (
                  <ArrowRight size={18} color={colors.white} strokeWidth={2} />
                ) : undefined
              }
            />
          </View>
        </Card>

        <View style={styles.footer}>
          <Pressable
            onPress={() => router.replace('/(auth)/login')}
            disabled={submitting}
            accessibilityRole="link"
            style={styles.footerAction}
          >
            <Text style={styles.footerMutedText}>
              Already have an account?{' '}
              <Text style={styles.brandLinkText}>Sign in</Text>
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Success Modal */}
      <Modal
        visible={createdUserId !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {}}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconCircle}>
              <CheckCircle2 size={34} color={colors.success.solid} strokeWidth={2} />
            </View>

            <Text style={styles.modalTitle}>Account Created!</Text>
            <Text style={styles.modalSubtitle}>
              Your YesITryMe account is ready. Save your User ID below before signing in.
            </Text>

            {createdUserId ? (
              <View style={styles.userIdBox}>
                <Text style={styles.userIdLabel}>Your User ID</Text>
                <Text style={styles.userIdValue} selectable>
                  {createdUserId}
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

            <View style={styles.modalReminder}>
              <AlertCircle size={18} color={colors.warning.text} strokeWidth={2} />
              <Text style={styles.modalReminderText}>
                Please save your User ID and password safely. You will need them to sign in to your account.
              </Text>
            </View>

            <Button
              title="Go to Sign In"
              onPress={handleGoToLogin}
              fullWidth
              rightIcon={<ArrowRight size={18} color={colors.white} strokeWidth={2} />}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
  },
  container: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: spacing.lg,
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  title: {
    ...typography.title,
    color: colors.slate[900],
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.body,
    fontSize: 14,
    color: colors.text.secondary,
    marginTop: spacing.xs,
    textAlign: 'center',
    maxWidth: 320,
  },
  card: {
    padding: spacing.lg,
  },
  cardLocked: {
    opacity: 0.72,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    ...typography.subheading,
    color: colors.slate[900],
  },
  lookupBody: {
    gap: spacing.md,
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  chip: {
    flex: 1,
    minHeight: touchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  chipActive: {
    backgroundColor: colors.brand.softBg,
    borderColor: colors.brand.accent,
  },
  chipInactive: {
    backgroundColor: colors.white,
    borderColor: colors.border,
  },
  chipText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  chipTextActive: {
    color: colors.brand.solid,
  },
  chipTextInactive: {
    color: colors.slate[600],
  },
  sponsorValidatedBox: {
    backgroundColor: colors.success.bg,
    borderWidth: 1,
    borderColor: colors.success.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  sponsorValidatedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  changeSponsorButton: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  changeSponsorText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brand.solid,
  },
  sponsorNameText: {
    ...typography.subheading,
    color: colors.slate[900],
  },
  sponsorMetaText: {
    ...typography.caption,
    fontSize: 13,
    color: colors.success.text,
  },
  lockNotice: {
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
  lockNoticeText: {
    ...typography.caption,
    fontFamily: fonts.medium,
    color: colors.warning.text,
    flex: 1,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.info.bg,
    borderWidth: 1,
    borderColor: colors.info.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginBottom: spacing.sm,
  },
  infoBoxText: {
    ...typography.caption,
    fontFamily: fonts.medium,
    color: colors.info.text,
    flex: 1,
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.success.bg,
    borderWidth: 1,
    borderColor: colors.success.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  successBoxText: {
    ...typography.caption,
    fontFamily: fonts.medium,
    color: colors.success.text,
    flex: 1,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.danger.bg,
    borderWidth: 1,
    borderColor: colors.danger.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  errorBoxText: {
    ...typography.caption,
    fontFamily: fonts.medium,
    color: colors.danger.text,
    flex: 1,
  },
  formFields: {
    gap: spacing.lg,
  },
  rowTwoCol: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  col: {
    flex: 1,
  },
  otpGroup: {
    gap: spacing.sm + 2,
  },
  otpDisplayBox: {
    backgroundColor: colors.brand.softBg,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: 'center',
    gap: spacing.xs,
  },
  otpDisplayLabel: {
    ...typography.label,
    color: colors.brand.softText,
  },
  otpDisplayCode: {
    fontFamily: fonts.bold,
    fontSize: 26,
    letterSpacing: 6,
    color: colors.slate[900],
  },
  otpDisplayHint: {
    ...typography.caption,
    color: colors.brand.softText,
    textAlign: 'center',
  },
  otpVerifyBlock: {
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  otpLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  inlineLabel: {
    ...typography.label,
    color: colors.slate[700],
  },
  requiredMark: {
    color: colors.danger.solid,
  },
  otpInputText: {
    fontFamily: fonts.semiBold,
    fontSize: 18,
    letterSpacing: 4,
    textAlign: 'center',
  },
  eyeButton: {
    minWidth: touchTarget - 4,
    minHeight: touchTarget - 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -spacing.sm,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget,
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  checkboxDisabled: {
    opacity: 0.6,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: radius.xs,
    borderWidth: 2,
    borderColor: colors.slate[300],
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: colors.brand.solid,
    borderColor: colors.brand.solid,
  },
  checkboxLabel: {
    ...typography.body,
    fontSize: 14,
    color: colors.slate[800],
    flex: 1,
  },
  checkboxHighlight: {
    fontFamily: fonts.semiBold,
    color: colors.brand.solid,
  },
  fieldErrorText: {
    ...typography.caption,
    color: colors.danger.solid,
    marginTop: spacing.xxs,
  },
  footer: {
    alignItems: 'center',
    paddingBottom: spacing.md,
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
  },
  brandLinkText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brand.solid,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
    ...shadows.floating,
  },
  modalIconCircle: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.success.bg,
    borderWidth: 1,
    borderColor: colors.success.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    ...typography.title,
    color: colors.slate[900],
    textAlign: 'center',
  },
  modalSubtitle: {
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
    fontSize: 24,
    color: colors.slate[900],
    letterSpacing: 1,
  },
  copyButton: {
    marginTop: spacing.sm,
  },
  modalReminder: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.warning.bg,
    borderWidth: 1,
    borderColor: colors.warning.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  modalReminderText: {
    ...typography.caption,
    fontFamily: fonts.medium,
    color: colors.warning.text,
    flex: 1,
  },
});
