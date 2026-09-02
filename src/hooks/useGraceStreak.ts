import { useMemo } from 'react';

import { isManualGraceDay } from '@/hooks/useGraceMode';
import { useSettingsStore } from '@/store/settingsStore';
import type { Habit } from '@/types';
import { currentStreak } from '@/utils';

/**
 * Returns a streak function that forgives days you were not expected to show
 * up — a habit's run isn't broken by a week you explicitly asked the app to go
 * easy on you.
 *
 * Cycle phase used to be a second source of forgiveness here, unioned with the
 * manual window. It was always false in the shipped app: deriving a phase needs
 * logged periods, and period logging lived on a route that was never
 * registered, so this collapsed to the plain streak for everyone. It went with
 * the rest of that feature.
 */
export function useGraceStreak(): (habit: Habit) => number {
  const graceFrom = useSettingsStore((s) => s.graceFrom);
  const graceUntil = useSettingsStore((s) => s.graceUntil);

  return useMemo(() => {
    if (!graceFrom || !graceUntil) return (h: Habit) => currentStreak(h);
    const isGraceDay = (d: string) => isManualGraceDay(d, { from: graceFrom, until: graceUntil });
    return (h: Habit) => currentStreak(h, { isGraceDay });
  }, [graceFrom, graceUntil]);
}
