/**
 * Safe haptic feedback utility respecting user settings and platform availability.
 */

import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { useSettingsStore } from '../../features/settings/settingsStore';

function isSupported(): boolean {
  return (Platform.OS === 'ios' || Platform.OS === 'android') && useSettingsStore.getState().hapticsEnabled;
}

export async function hapticSelection(): Promise<void> {
  if (!isSupported()) return;
  try {
    await Haptics.selectionAsync();
  } catch {
    // Ignore on devices without haptic hardware
  }
}

export async function hapticImpact(
  style: 'light' | 'medium' = 'light',
): Promise<void> {
  if (!isSupported()) return;
  try {
    await Haptics.impactAsync(
      style === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
    );
  } catch {
    // Ignore on unsupported devices
  }
}

export async function hapticSuccess(): Promise<void> {
  if (!isSupported()) return;
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // Ignore on unsupported devices
  }
}
