import React, { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';

import {
  colors,
  fonts,
  radius,
  shadows,
  spacing,
  touchTarget,
} from '../../theme/tokens';

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Whether the body is wrapped in a ScrollView. Set false when rendering a FlatList inside. */
  scroll?: boolean;
  /** Wrap the sheet in KeyboardAvoidingView for forms and inputs. */
  keyboardAvoiding?: boolean;
  /** Dismiss when tapping the dimmed backdrop. */
  dismissOnBackdropPress?: boolean;
  /** Show the drag handle pill at the top of the sheet. */
  showHandle?: boolean;
  /** Show the close button in the header. */
  showCloseButton?: boolean;
  /** Maximum sheet height relative to viewport (default '85%'). */
  maxHeight?: DimensionValue;
  contentContainerStyle?: StyleProp<ViewStyle>;
  sheetStyle?: StyleProp<ViewStyle>;
}

const SHEET_SLIDE_DISTANCE = 420;
const OPEN_DURATION_MS = 260;
const CLOSE_DURATION_MS = 200;

export function BottomSheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
  scroll = true,
  keyboardAvoiding = false,
  dismissOnBackdropPress = true,
  showHandle = true,
  showCloseButton = true,
  maxHeight = '85%',
  contentContainerStyle,
  sheetStyle,
}: BottomSheetProps): React.ReactElement | null {
  const insets = useSafeAreaInsets();
  const [modalMounted, setModalMounted] = useState(visible);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [backdropOpacity] = useState(
    () => new Animated.Value(visible ? 1 : 0),
  );
  const [translateY] = useState(
    () => new Animated.Value(visible ? 0 : SHEET_SLIDE_DISTANCE),
  );

  if (visible && !modalMounted) {
    setModalMounted(true);
  }

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {
        // Ignore preference read errors and keep default animation behavior.
      });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (visible) {
      if (reduceMotion) {
        backdropOpacity.setValue(1);
        translateY.setValue(0);
        return;
      }

      backdropOpacity.setValue(0);
      translateY.setValue(SHEET_SLIDE_DISTANCE);

      const animation = Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: OPEN_DURATION_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          damping: 26,
          stiffness: 280,
          mass: 0.9,
          useNativeDriver: true,
        }),
      ]);
      animation.start();

      return () => {
        animation.stop();
      };
    }

    if (!modalMounted) {
      return;
    }

    const animation = Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: reduceMotion ? 0 : CLOSE_DURATION_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: SHEET_SLIDE_DISTANCE,
        duration: reduceMotion ? 0 : CLOSE_DURATION_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);

    animation.start(({ finished }) => {
      if (finished) {
        setModalMounted(false);
      }
    });

    return () => {
      animation.stop();
    };
  }, [visible, reduceMotion, modalMounted, backdropOpacity, translateY]);

  if (!modalMounted) {
    return null;
  }

  const hasHeader = Boolean(title || subtitle || showCloseButton);
  const bottomInsetPadding = Math.max(insets.bottom, spacing.lg);

  const bodyContent = scroll ? (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.body,
        !footer && { paddingBottom: bottomInsetPadding },
        contentContainerStyle,
      ]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      bounces={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View
      style={[
        styles.bodyNonScroll,
        !footer && { paddingBottom: bottomInsetPadding },
        contentContainerStyle,
      ]}
    >
      {children}
    </View>
  );

  const sheetNode = (
    <Animated.View
      accessibilityViewIsModal
      style={[
        styles.sheet,
        { maxHeight, transform: [{ translateY }] },
        sheetStyle,
      ]}
    >
      {showHandle ? (
        <View style={styles.handleWrap}>
          <View style={styles.handle} />
        </View>
      ) : null}

      {hasHeader ? (
        <View
          style={[
            styles.header,
            !showHandle && styles.headerNoHandle,
          ]}
        >
          <View style={styles.headerText}>
            {title ? (
              <Text style={styles.title} numberOfLines={2}>
                {title}
              </Text>
            ) : null}
            {subtitle ? (
              <Text style={styles.subtitle} numberOfLines={2}>
                {subtitle}
              </Text>
            ) : null}
          </View>

          {showCloseButton ? (
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={4}
              style={({ pressed }) => [
                styles.closeButton,
                pressed && styles.closeButtonPressed,
              ]}
            >
              <X size={20} color={colors.slate[600]} strokeWidth={2.2} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {bodyContent}

      {footer ? (
        <View
          style={[
            styles.footer,
            { paddingBottom: Math.max(insets.bottom, spacing.md) },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </Animated.View>
  );

  return (
    <Modal
      visible={modalMounted}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdropOpacity }]}
        >
          <Pressable
            style={styles.backdropPress}
            onPress={dismissOnBackdropPress ? onClose : undefined}
            accessibilityRole="button"
            accessibilityLabel="Dismiss sheet"
          />
        </Animated.View>

        {keyboardAvoiding ? (
          <KeyboardAvoidingView
            style={styles.keyboardContainer}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            pointerEvents="box-none"
          >
            {sheetNode}
          </KeyboardAvoidingView>
        ) : (
          sheetNode
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  backdropPress: {
    flex: 1,
  },
  keyboardContainer: {
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl + 4,
    borderTopRightRadius: radius.xl + 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.slate[200],
    overflow: 'hidden',
    ...shadows.floating,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: spacing.sm + 2,
    paddingBottom: spacing.xs,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.slate[300],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.xl,
    paddingRight: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.slate[200],
  },
  headerNoHandle: {
    paddingTop: spacing.md,
  },
  headerText: {
    flex: 1,
    paddingRight: spacing.sm,
  },
  title: {
    fontFamily: fonts.semiBold,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.2,
    color: colors.text.primary,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text.muted,
    marginTop: 2,
  },
  closeButton: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonPressed: {
    backgroundColor: colors.slate[100],
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  bodyNonScroll: {
    flexShrink: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.slate[200],
  },
});
