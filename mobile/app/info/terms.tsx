import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Stack, router, type Href } from 'expo-router';
import { Mail, MapPin, Phone, Shield } from 'lucide-react-native';

import { Button, Card, Screen } from '@/components/ui';
import { colors, fonts, radius, spacing, typography } from '@/theme/tokens';

interface LegalSection {
  number: number;
  title: string;
  body: string[];
  bullets?: string[];
}

const TERMS_SECTIONS: readonly LegalSection[] = [
  {
    number: 1,
    title: 'Introduction',
    body: [
      'Welcome to YesITryMe ("we," "our," or "us"). These Terms and Conditions govern your use of our platform, mobile application, and services. By accessing or using YesITryMe, you agree to be bound by these terms.',
      'YesITryMe provides digital platform features including member tools, shopping, utility recharges, educational resources, and referral tracking.',
    ],
  },
  {
    number: 2,
    title: 'Definitions',
    body: ['For the purpose of these Terms and Conditions:'],
    bullets: [
      '"Service" refers to the YesITryMe website, mobile app, and associated features.',
      '"User," "you," and "your" refer to the individual accessing or using the Service.',
      '"Content" refers to text, images, videos, and other materials available on the platform.',
      '"Program" or "Course" refers to educational or training material made available through the platform.',
    ],
  },
  {
    number: 3,
    title: 'Account Registration',
    body: ['To access member features, you must register an account. You agree to:'],
    bullets: [
      'Provide accurate, current, and complete information during registration.',
      'Keep your account credentials confidential and secure.',
      'Accept responsibility for activities performed under your account.',
      'Notify our support team immediately of any unauthorized access.',
    ],
  },
  {
    number: 4,
    title: 'Use of Service',
    body: ['You may use the Service for lawful purposes only. You agree not to:'],
    bullets: [
      'Use the Service for any unlawful, misleading, or unauthorized purpose.',
      'Share your password or account access with others.',
      'Attempt unauthorized access to platform servers, data, or accounts.',
      'Disrupt, reverse-engineer, or use automated tools against the Service.',
      'Copy, redistribute, or exploit platform content without written permission.',
    ],
  },
  {
    number: 5,
    title: 'Payments, Orders, and Refunds',
    body: [
      'Purchases, shop orders, and utility recharges made through the platform are subject to applicable pricing, taxes, and payment verification rules.',
    ],
    bullets: [
      'You agree to pay all fees and taxes associated with your confirmed orders.',
      'Payments are non-refundable unless otherwise specified by law or order policy.',
      'Service pricing and availability may be updated with reasonable notice.',
    ],
  },
  {
    number: 6,
    title: 'Nominee Agreement and Commission Policy',
    body: [
      'You may designate a business nominee from your eligible blood relation in accordance with platform rules and Terms & Conditions.',
      'YesITryMe operates on a referral-based model. Any commissions are strictly variable and linked to verified business activity under applicable plan rules. Commissions are NOT a salary, and there is no fixed or guaranteed income.',
    ],
    bullets: [
      'Designating a nominee is optional but recommended for account continuity.',
      'No fixed, minimum, or guaranteed earnings are promised.',
      'Actual results depend on personal effort, skills, and verified activity.',
    ],
  },
  {
    number: 7,
    title: 'Intellectual Property',
    body: [
      'The Service and its original content, branding, trademarks, and software features are owned by YesITryMe and protected by applicable intellectual property laws.',
      'You may not reproduce, modify, republish, or transmit platform materials without prior written consent.',
    ],
  },
  {
    number: 8,
    title: 'Privacy Policy',
    body: [
      'Your privacy matters to us. Please review our Privacy Policy to understand how we collect, use, protect, and retain your personal information and KYC documents.',
    ],
  },
  {
    number: 9,
    title: 'Third-Party Integrations',
    body: [
      'Certain features may rely on trusted third-party service providers such as payment gateways, cloud storage, or recharge APIs. We share only the minimum information required to fulfill your request.',
    ],
    bullets: [
      'We never ask for your third-party account passwords.',
      'Integration data is used solely to deliver features and prevent fraud.',
      'Third-party terms and policies may apply to external services.',
    ],
  },
  {
    number: 10,
    title: 'Disclaimers',
    body: [
      'THE SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED.',
      'We do not guarantee uninterrupted, error-free operation and may update or discontinue features at any time.',
    ],
  },
  {
    number: 11,
    title: 'Limitation of Liability',
    body: [
      'To the maximum extent permitted by law, YesITryMe shall not be liable for any indirect, incidental, special, consequential, or punitive damages, including loss of profits, data, or goodwill arising from use of the Service.',
    ],
  },
  {
    number: 12,
    title: 'Termination',
    body: [
      'We reserve the right to suspend or terminate accounts that breach these Terms, engage in fraudulent activity, or violate applicable law.',
      'You may stop using the Service at any time or contact support regarding account closure.',
    ],
  },
  {
    number: 13,
    title: 'Changes to Terms',
    body: [
      'We may revise these Terms & Conditions from time to time. When material changes are made, we will provide notice through the platform or email before the updated terms take effect.',
    ],
  },
];

export default function TermsScreen(): React.ReactElement {
  return (
    <>
      <Stack.Screen
        options={{
          title: 'Terms & Conditions',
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
        edges={['bottom']}
        contentContainerStyle={styles.container}
      >
        <Card variant="accent" style={styles.headerCard}>
          <View style={styles.headerIcon}>
            <Shield size={22} color={colors.brand.solid} strokeWidth={2} />
          </View>
          <View style={styles.headerCopy}>
            <Text style={styles.headerTitle}>YesITryMe Legal Agreement</Text>
            <Text style={styles.headerSubtitle}>
              Please read these 14 sections carefully before using the platform.
            </Text>
          </View>
        </Card>

        {TERMS_SECTIONS.map((section) => (
          <Card key={section.number} style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.numberChip}>
                <Text style={styles.numberText}>{section.number}</Text>
              </View>
              <Text style={styles.sectionTitle}>{section.title}</Text>
            </View>

            {section.body.map((paragraph) => (
              <Text key={paragraph} style={styles.bodyText}>
                {paragraph}
              </Text>
            ))}

            {section.bullets ? (
              <View style={styles.bulletList}>
                {section.bullets.map((bullet) => (
                  <View key={bullet} style={styles.bulletRow}>
                    <View style={styles.bulletDot} />
                    <Text style={styles.bulletText}>{bullet}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>
        ))}

        <Card style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.numberChip}>
              <Text style={styles.numberText}>14</Text>
            </View>
            <Text style={styles.sectionTitle}>Contact Information</Text>
          </View>
          <Text style={styles.bodyText}>
            If you have questions about these Terms & Conditions, contact us:
          </Text>

          <View style={styles.contactList}>
            <View style={styles.contactRow}>
              <Mail size={16} color={colors.brand.solid} strokeWidth={2} />
              <Text style={styles.contactText}>
                yesitrymeofficial@gmail.com
              </Text>
            </View>
            <View style={styles.contactRow}>
              <Phone size={16} color={colors.brand.solid} strokeWidth={2} />
              <Text style={styles.contactText}>+91 70669 16324</Text>
            </View>
            <View style={styles.contactRow}>
              <MapPin size={16} color={colors.brand.solid} strokeWidth={2} />
              <Text style={styles.contactText}>
                395, Mahadev Nagar, Behind Devakate Hospital, Arvi, Tal. Shirur
                Kasar, Dist. Beed, Maharashtra 413249, India
              </Text>
            </View>
          </View>
        </Card>

        <View style={styles.footerActions}>
          <Button
            title="Read Privacy Policy"
            variant="outline"
            fullWidth
            onPress={() => router.push('/info/privacy' as Href)}
          />
          <Button
            title="Contact Support"
            variant="secondary"
            fullWidth
            onPress={() => router.push('/info/contact' as Href)}
          />
        </View>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.md,
    paddingBottom: spacing.xxxl,
  },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.brand.softBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    ...typography.subheading,
    color: colors.brand.softText,
  },
  headerSubtitle: {
    ...typography.caption,
    color: colors.slate[700],
  },
  sectionCard: {
    gap: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    marginBottom: spacing.xxs,
  },
  numberChip: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    backgroundColor: colors.brand.solid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  sectionTitle: {
    ...typography.subheading,
    flex: 1,
  },
  bodyText: {
    ...typography.body,
    fontSize: 14,
    lineHeight: 21,
    color: colors.slate[700],
  },
  bulletList: {
    gap: spacing.xs + 2,
    paddingTop: spacing.xxs,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.brand.accent,
    marginTop: 7,
  },
  bulletText: {
    ...typography.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.slate[700],
    flex: 1,
  },
  contactList: {
    gap: spacing.sm,
    backgroundColor: colors.slate[50],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.slate[200],
    padding: spacing.md,
    marginTop: spacing.xs,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  contactText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    color: colors.text.primary,
    flex: 1,
  },
  footerActions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
