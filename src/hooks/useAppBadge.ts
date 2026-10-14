import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useHabitsStore } from '@/store/habitsStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useToday } from '@/store/todayStore';
import { openCount } from '@/utils';

type BadgingNavigator = Navigator & {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/** Whether this browser can put a number on the installed app's icon. */
export function canBadge(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    typeof (navigator as BadgingNavigator).setAppBadge === 'function'
  );
}

/**
 * The number on the app icon: habits still to do today, and nothing at all at
 * zero — or ever, unless asked for (Settings → Reminders, off by default).
 *
 * Set here while the app is open, from the same count as the day's "4 of 6";
 * while it is closed, each reminder that arrives carries the count for its own
 * moment (`pushPlan`), so the first one of a morning replaces last night's.
 */
export function useAppBadge() {
  const enabled = useSettingsStore((s) => s.reminders.badge);
  const habits = useHabitsStore((s) => s.habits);
  const today = useToday();

  useEffect(() => {
    if (!canBadge()) return;
    const nav = navigator as BadgingNavigator;
    const n = enabled ? openCount(habits, today) : 0;
    // A refused badge (no permission yet) changes nothing the person relies
    // on: the count is a convenience, and the next change tries again.
    void (n > 0 ? nav.setAppBadge!(n) : nav.clearAppBadge!()).catch(() => undefined);
  }, [enabled, habits, today]);
}
