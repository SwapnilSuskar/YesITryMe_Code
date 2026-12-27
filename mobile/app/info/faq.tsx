import React, { useState } from 'react';
import {
  LayoutAnimation,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, router, type Href } from 'expo-router';
import { ChevronDown, ChevronUp, HelpCircle, Mail } from 'lucide-react-native';

import { Button, Card, Screen, SectionHeader } from '@/components/ui';
import {
  colors,
  fonts,
  radius,
  spacing,
  touchTarget,
  typography,
} from '@/theme/tokens';
import { tapLight } from '@/utils/haptics';

interface FaqItem {
  q: string;
  a: string;
}

const FAQS: readonly FaqItem[] = [
  {
    q: 'What is YesITryMe?',
    a: 'YesITryMe is a digital platform focused on practical skill development, affiliate and network education, shopping, and utility recharges. Our approach follows: Learn, Implement, Refer, and Grow responsibly.',
  },
  {
    q: 'What is Affiliate Marketing?',
    a: 'Affiliate marketing is a referral model where participants earn variable commissions by promoting eligible products or services in accordance with platform rules.',
  },
  {
    q: 'Who can join YesITryMe?',
    a: 'Anyone aged 18 or older with a smartphone, internet connection, and willingness to learn can register — including students, professionals, homemakers, and entrepreneurs.',
  },
  {
    q: 'How can members earn on the platform?',
    a: 'Earnings, if any, are performance-based and variable:\n• Eligible direct referrals\n• Team-level commissions based on verified business activity\n• Performance-based bonuses and rank milestones\n• Eligible social earning video tasks',
  },
  {
    q: 'What kind of learning resources does YesITryMe cover?',
    a: 'Educational materials cover topics such as digital marketing fundamentals, social media optimization, content creation, lead generation, communication, and personal branding.',
  },
  {
    q: 'Is YesITryMe a legitimate business?',
    a: 'Yes. YesITryMe operates from Maharashtra, India and tracks all eligible transactions, KYC reviews, orders, and payouts inside your member dashboard.',
  },
  {
    q: 'How do I create an account?',
    a: 'You can register inside the mobile app or on the official website using a valid sponsor ID and mobile OTP verification.',
  },
  {
    q: 'Do I need to pay to create an account?',
    a: 'Creating an account is free, and guests can browse the Shop anytime. Note that the mobile app does not sell digital packages or courses — Existing Purchases is strictly a read-only history.',
  },
  {
    q: 'When and how are payouts processed?',
    a: 'Eligible payouts are processed according to the platform payout schedule once your account meets KYC verification, minimum threshold, and applicable TDS guidelines.',
  },
  {
    q: 'Can I use YesITryMe from home?',
    a: 'Yes. YesITryMe is a digital-first platform, so you can track your account, orders, recharges, and tasks anytime from your smartphone.',
  },
  {
    q: 'Is support available if I have issues?',
    a: 'Yes. You can reach our support team through the Contact Us form in this app, by email at yesitrymeofficial@gmail.com, or by phone at +91 70669 16324.',
  },
  {
    q: 'Can I build a team under my referral ID?',
    a: 'Yes. You can share your referral link or QR code to invite others. Your team structure and level progress are visible under My Team.',
  },
  {
    q: 'Is there any income guarantee?',
    a: 'No earnings are guaranteed. YesITryMe does not offer a salary, fixed return, or guaranteed income. Any commissions depend entirely on individual effort, skills, consistency, and verified activity.',
  },
  {
    q: 'How do I contact YesITryMe support?',
    a: 'Reach us anytime:\n• Email: yesitrymeofficial@gmail.com\n• Phone: +91 70669 16324\n• Website: www.yesitryme.com',
  },
];

export default function FaqScreen(): React.ReactElement {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const toggleItem = (index: number): void => {
    void tapLight();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpenIndex((prev) => (prev === index ? null : index));
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'FAQ',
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
        <SectionHeader
          eyebrow="Help Center"
          title="Frequently Asked Questions"
          subtitle="Clear answers about accounts, KYC, payouts, support, and platform guidelines."
        />

        <View style={styles.accordionList}>
          {FAQS.map((item, index) => {
            const isOpen = openIndex === index;
            return (
              <Card
                key={item.q}
                padded={false}
                style={[styles.faqCard, isOpen && styles.faqCardOpen]}
              >
                <Pressable
                  onPress={() => toggleItem(index)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isOpen }}
                  accessibilityLabel={`${index + 1}. ${item.q}`}
                  style={({ pressed }) => [
                    styles.questionRow,
                    pressed && styles.questionRowPressed,
                  ]}
                >
                  <View
                    style={[
                      styles.indexBadge,
                      isOpen && styles.indexBadgeOpen,
                    ]}
                  >
                    <Text
                      style={[
                        styles.indexText,
                        isOpen && styles.indexTextOpen,
                      ]}
                    >
                      {index + 1}
                    </Text>
                  </View>

                  <Text
                    style={[
                      styles.questionText,
                      isOpen && styles.questionTextOpen,
                    ]}
                  >
                    {item.q}
                  </Text>

                  {isOpen ? (
                    <ChevronUp
                      size={20}
                      color={colors.brand.solid}
                      strokeWidth={2.2}
                    />
                  ) : (
                    <ChevronDown
                      size={20}
                      color={colors.slate[500]}
                      strokeWidth={2}
                    />
                  )}
                </Pressable>

                {isOpen ? (
                  <View style={styles.answerBox}>
                    <Text style={styles.answerText}>{item.a}</Text>
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>

        <Card variant="accent" style={styles.ctaCard}>
          <View style={styles.ctaHeader}>
            <HelpCircle size={22} color={colors.brand.solid} strokeWidth={2} />
            <Text style={styles.ctaTitle}>Still have questions?</Text>
          </View>
          <Text style={styles.ctaDesc}>
            If you didn&apos;t find what you were looking for, our support team
            is happy to help.
          </Text>
          <Button
            title="Contact Us"
            variant="primary"
            fullWidth
            leftIcon={<Mail size={17} color={colors.white} strokeWidth={2} />}
            onPress={() => router.push('/info/contact' as Href)}
          />
        </Card>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  accordionList: {
    gap: spacing.sm + 2,
  },
  faqCard: {
    overflow: 'hidden',
  },
  faqCardOpen: {
    borderColor: colors.brand.softBorder,
  },
  questionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touchTarget + 8,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.md,
    gap: spacing.sm + 2,
  },
  questionRowPressed: {
    backgroundColor: colors.slate[50],
  },
  indexBadge: {
    width: 26,
    height: 26,
    borderRadius: radius.sm,
    backgroundColor: colors.slate[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexBadgeOpen: {
    backgroundColor: colors.brand.solid,
  },
  indexText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.slate[600],
    fontVariant: ['tabular-nums'],
  },
  indexTextOpen: {
    color: colors.white,
  },
  questionText: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text.primary,
  },
  questionTextOpen: {
    color: colors.brand.softText,
  },
  answerBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.brand.softBorder,
    backgroundColor: colors.brand.softBg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  answerText: {
    ...typography.body,
    fontSize: 14,
    lineHeight: 21,
    color: colors.slate[700],
  },
  ctaCard: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  ctaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  ctaTitle: {
    ...typography.subheading,
    color: colors.brand.softText,
  },
  ctaDesc: {
    ...typography.body,
    fontSize: 14,
    color: colors.slate[700],
    marginBottom: spacing.xs,
  },
});
