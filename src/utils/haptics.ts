import * as Haptics from 'expo-haptics';

import { useSettingsStore } from '@/store/settingsStore';

/**
 * Thin wrappers so screens can express intent without importing the enum
 * everywhere. Gated on the user's "Haptic feedback" setting, and failing
 * silently on web / unsupported devices.
 */
function enabled(): boolean {
  return useSettingsStore.getState().hapticsEnabled;
}

export const haptic = {
  light: () => {
    if (!enabled()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  },
  medium: () => {
    if (!enabled()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  },
  success: () => {
    if (!enabled()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  },
  warning: () => {
    if (!enabled()) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  },
  select: () => {
    if (!enabled()) return;
    Haptics.selectionAsync().catch(() => {});
  },
};
