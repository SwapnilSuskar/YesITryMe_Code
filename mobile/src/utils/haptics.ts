import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const IS_WEB = Platform.OS === 'web';

export async function tapLight(): Promise<void> {
  if (IS_WEB) return;
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // Ignore on devices without haptic support.
  }
}

export async function tapMedium(): Promise<void> {
  if (IS_WEB) return;
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  } catch {
    // Ignore on devices without haptic support.
  }
}

export async function notifySuccess(): Promise<void> {
  if (IS_WEB) return;
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // Ignore on devices without haptic support.
  }
}

export async function notifyWarning(): Promise<void> {
  if (IS_WEB) return;
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  } catch {
    // Ignore on devices without haptic support.
  }
}

export async function notifyError(): Promise<void> {
  if (IS_WEB) return;
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  } catch {
    // Ignore on devices without haptic support.
  }
}
