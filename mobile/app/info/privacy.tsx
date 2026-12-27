import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Stack, router, type Href } from 'expo-router';
import { Lock, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react-native';

import { Button, Card, Screen } from '@/components/ui';
import { colors, fonts, radius, spacing, typography } from '@/theme/tokens';

interface PolicySection {
  number: number;
  title: string;
  body: string[];
  bullets?: string[];
}

const PRIVACY_SECTIONS: readonly PolicySection[] = [
  {
    number: 1,
    title: 'Scope & Overview',
    body: [
      'This Privacy Policy explains how YesITryMe ("we," "our," or "us") collects, uses, discloses, and protects information when you use our mobile app, website, and platform services.',
      'By accessing or using our services, you consent to the data practices described in this policy.',
    ],
  },
  {
    number: 2,
    title: 'Information We Collect',
    body: ['Depending on the features you use, we may collect:'],
    bullets: [
      'Account & Profile: Name, member ID, email, mobile number, address, city, state, sponsor details, and optional profile photo.',
      'KYC & Compliance: Bank holder name, bank account number, IFSC, branch, and submitted Aadhaar, PAN, and bank proof images solely for verification.',
      'Nominee Details: Nominee name, blood relation, mobile number, and address when you choose to add one.',
      'Platform Activity: Shop orders, recharge history, wallet transactions, and eligible video task engagements.',
    ],
  },
  {
    number: 3,
    title: 'Third-Party Integrations',
    body: [
      'We use trusted third-party providers (such as cloud media storage, payment gateways, and recharge partners) to deliver core features.',
    ],
    bullets: [
      'We request only the minimum data required to fulfill each action.',
      'We never ask for your third-party account passwords.',
      'Data is used to confirm actions, prevent fraud, and maintain audit logs.',
    ],
  },
  {
    number: 4,
    title: 'Data Sharing & Retention',
    body: [
      'We never sell your personal data. Limited information is shared strictly with vetted processors bound by confidentiality to operate the Service.',
    ],
    bullets: [
      'Financial and KYC records are retained as required by applicable Indian law.',
      'Activity logs are cleaned up when no longer needed for security or fraud prevention.',
      'You may request account or data deletion by contacting our support team.',
    ],
  },
  {
    number: 5,
    title: 'Security & Your Rights',
    body: [
      'We apply industry-standard safeguards including TLS encryption in transit, secure device token storage, and restricted internal access controls.',
    ],
    bullets: [
      'Access & Correction: View your details in-app and contact support for updates.',
      'Withdrawal & Deletion: Request deletion or withdraw consent where legally permitted.',
      'Data Portability: Request a copy of your stored data via email.',
      'Compliance: Operated in alignment with applicable Indian IT Act guidelines.',
    ],
  },
];

export default function PrivacyPolicyScreen(): React.ReactElement {
  return (
    <>
      <Stack.Screen
        options={{
          title: 'Privacy Policy',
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
            <ShieldCheck size={22} color={colors.brand.solid} strokeWidth={2} />
          </View>
          <View style={styles.headerCopy}>
            <Text style={styles.headerTitle}>YesITryMe Privacy Policy</Text>
            <Text style={styles.headerSubtitle}>
              How we collect, use, and protect your personal information.
            </Text>
          </View>
        </Card>

        {PRIVACY_SECTIONS.map((section) => (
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
              <Text style={styles.numberText}>6</Text>
            </View>
            <Text style={styles.sectionTitle}>Contact & Updates</Text>
          </View>
          <Text style={styles.bodyText}>
            We may update this Privacy Policy to reflect new features or legal
            requirements. Material updates will be communicated through the app
            or email. For privacy questions, reach us at:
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
                395, Mahadev Nagar, Behind Devakate Hospital, Arvi, Maharashtra,
                India 413249
              </Text>
            </View>
          </View>

          <View style={styles.trustRow}>
            <Lock size={14} color={colors.success.text} strokeWidth={2} />
            <Text style={styles.trustText}>
              Sensitive tokens and KYC inputs are never logged on your device.
            </Text>
          </View>
        </Card>

        <View style={styles.footerActions}>
          <Button
            title="View Terms & Conditions"
            variant="outline"
            fullWidth
            onPress={() => router.push('/info/terms' as Href)}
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
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    backgroundColor: colors.success.bg,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.success.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.xs,
  },
  trustText: {
    ...typography.caption,
    color: colors.success.text,
    flex: 1,
  },
  footerActions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
