import React, { useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import {
  AlertCircle,
  CheckCircle2,
  Mail,
  MapPin,
  Phone,
  Send,
  User,
} from 'lucide-react-native';

import {
  Button,
  Card,
  Input,
  ListRow,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { sendContactMessage } from '@/services/accountApi';
import { extractApiError } from '@/services/apiClient';
import { useAuthStore } from '@/store/useAuthStore';
import { useNetworkStore } from '@/store/useNetworkStore';
import {
  colors,
  fonts,
  radius,
  spacing,
  typography,
} from '@/theme/tokens';
import { notifyError, notifySuccess, tapLight } from '@/utils/haptics';

const SUPPORT_EMAIL = 'yesitrymeofficial@gmail.com';
const SUPPORT_PHONE = '+91 70669 16324';
const SUPPORT_PHONE_DIAL = '+917066916324';
const SUPPORT_ADDRESS =
  '395, Mahadev Nagar, Behind Devakate Hospital, Arvi, Tal. Shirur Kasar, Dist. Beed, Maharashtra 413249';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface ContactErrors {
  name?: string;
  email?: string;
  message?: string;
}

export default function ContactScreen(): React.ReactElement {
  const user = useAuthStore((state) => state.user);
  const isOffline = useNetworkStore((state) => state.isOffline);

  const initialName = user
    ? `${user.firstName} ${user.lastName}`.trim()
    : '';
  const initialEmail = user?.email ?? '';

  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<ContactErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const submittingRef = useRef(false);

  const openLink = async (url: string): Promise<void> => {
    void tapLight();
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      }
    } catch {
      // Ignore if device has no handler for mailto/tel
    }
  };

  const validate = (): ContactErrors => {
    const next: ContactErrors = {};
    if (name.trim().length < 2) {
      next.name = 'Please enter your name (at least 2 characters).';
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      next.email = 'Please enter a valid email address.';
    }
    if (message.trim().length < 10) {
      next.message = 'Please write at least 10 characters in your message.';
    }
    return next;
  };

  const handleSubmit = async (): Promise<void> => {
    if (submittingRef.current || submitting) return;
    setSubmitError(null);

    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      void notifyError();
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await sendContactMessage({
        name: name.trim(),
        email: email.trim(),
        message: message.trim(),
      });
      void notifySuccess();
      setSubmitted(true);
      setMessage('');
    } catch (error) {
      void notifyError();
      const info = extractApiError(
        error,
        'Failed to send your message. Please try again shortly.',
      );
      setSubmitError(info.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Contact Us',
          headerStyle: { backgroundColor: colors.white },
          headerTitleStyle: {
            fontFamily: fonts.semiBold,
            fontSize: 18,
            color: colors.text.primary,
          },
          headerShadowVisible: false,
          headerTintColor: colors.slate[900],
        }}
      />

      <Screen
        scroll
        keyboardAvoiding
        edges={['bottom']}
        offline={isOffline}
        contentContainerStyle={styles.container}
      >
        <View style={styles.section}>
          <SectionHeader
            eyebrow="Reach Us"
            title="Support Channels"
            subtitle="Tap email or phone to contact our support team directly."
          />
          <Card padded={false} style={styles.groupedCard}>
            <ListRow
              title={SUPPORT_EMAIL}
              subtitle="Email support"
              icon={<Mail size={19} color={colors.brand.solid} strokeWidth={2} />}
              iconBg={colors.brand.softBg}
              iconBorder={colors.brand.softBorder}
              onPress={() => {
                void openLink(`mailto:${SUPPORT_EMAIL}`);
              }}
              divider
            />
            <ListRow
              title={SUPPORT_PHONE}
              subtitle="Customer care helpline"
              icon={<Phone size={19} color={colors.success.solid} strokeWidth={2} />}
              iconBg={colors.success.bg}
              iconBorder={colors.success.border}
              onPress={() => {
                void openLink(`tel:${SUPPORT_PHONE_DIAL}`);
              }}
              divider
            />
            <ListRow
              title="Arvi / Beed, Maharashtra"
              subtitle={SUPPORT_ADDRESS}
              subtitleNumberOfLines={4}
              icon={<MapPin size={19} color={colors.info.solid} strokeWidth={2} />}
              iconBg={colors.info.bg}
              iconBorder={colors.info.border}
              showChevron={false}
            />
          </Card>
        </View>

        <View style={styles.section}>
          <SectionHeader
            eyebrow="Write To Us"
            title="Send a Message"
            subtitle="We typically respond by email within 1–2 business days."
          />

          {submitted ? (
            <Card style={styles.successCard}>
              <View style={styles.successCircle}>
                <CheckCircle2
                  size={30}
                  color={colors.success.solid}
                  strokeWidth={2}
                />
              </View>
              <Text style={styles.successTitle}>Message Sent!</Text>
              <Text style={styles.successDesc}>
                Thank you for reaching out. Our support team has received your
                inquiry and will get back to you soon.
              </Text>
              <Button
                title="Send Another Message"
                variant="outline"
                size="sm"
                onPress={() => {
                  setSubmitted(false);
                  setSubmitError(null);
                }}
              />
            </Card>
          ) : (
            <Card style={styles.formCard}>
              <Input
                label="Full Name"
                required
                value={name}
                onChangeText={(text) => {
                  setName(text);
                  if (errors.name) {
                    setErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                placeholder="Your full name"
                autoCapitalize="words"
                editable={!submitting}
                error={errors.name}
                leftIcon={
                  <User size={18} color={colors.slate[500]} strokeWidth={2} />
                }
              />

              <Input
                label="Email Address"
                required
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (errors.email) {
                    setErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
                placeholder="you@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!submitting}
                error={errors.email}
                leftIcon={
                  <Mail size={18} color={colors.slate[500]} strokeWidth={2} />
                }
              />

              <Input
                label="Message"
                required
                value={message}
                onChangeText={(text) => {
                  setMessage(text);
                  if (errors.message) {
                    setErrors((prev) => ({ ...prev, message: undefined }));
                  }
                }}
                placeholder="Tell us how we can help you..."
                multiline
                numberOfLines={5}
                textAlignVertical="top"
                maxLength={1500}
                editable={!submitting}
                error={errors.message}
                style={styles.messageInput}
              />

              {submitError ? (
                <View style={styles.errorBanner} accessibilityRole="alert">
                  <AlertCircle
                    size={18}
                    color={colors.danger.text}
                    strokeWidth={2}
                  />
                  <Text style={styles.errorBannerText}>{submitError}</Text>
                </View>
              ) : null}

              <Button
                title={submitting ? 'Sending...' : 'Send Message'}
                variant="primary"
                fullWidth
                loading={submitting}
                disabled={submitting || isOffline}
                leftIcon={
                  <Send size={17} color={colors.white} strokeWidth={2} />
                }
                onPress={() => {
                  void handleSubmit();
                }}
              />
            </Card>
          )}
        </View>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  section: {
    gap: spacing.sm,
  },
  groupedCard: {
    overflow: 'hidden',
  },
  formCard: {
    gap: spacing.lg,
  },
  messageInput: {
    minHeight: 112,
    paddingTop: spacing.sm + 2,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.danger.bg,
    borderWidth: 1,
    borderColor: colors.danger.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorBannerText: {
    ...typography.label,
    color: colors.danger.text,
    flex: 1,
  },
  successCard: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  successCircle: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    backgroundColor: colors.success.bg,
    borderWidth: 1,
    borderColor: colors.success.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: {
    ...typography.heading,
    color: colors.success.text,
    textAlign: 'center',
  },
  successDesc: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
  },
});
