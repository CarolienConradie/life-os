import { useMemo } from 'react';

import { isManualGraceDay } from '@/hooks/useGraceMode';
import { selectSortedPeriods, useCycleStore } from '@/store/cycleStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { Habit } from '@/types';
import { averageCycleLength, averagePeriodLength, currentStreak, phaseOnDate } from '@/utils';

/**
 * Returns a streak function that forgives days you were not expected to show
 * up — a habit's run isn't broken by resting through your period, or through a
 * week you explicitly asked the app to go easy on you.
 */
export function useGraceStreak(): (habit: Habit) => number {
  const periods = useCycleStore(selectSortedPeriods);
  const graceFrom = useSettingsStore((s) => s.graceFrom);
  const graceUntil = useSettingsStore((s) => s.graceUntil);

  return useMemo(() => {
    // Two independent sources of forgiveness, unioned. Either one is enough to
    // keep a run alive. The manual window matters most in practice: without
    // cycle history — which the shipped app has no way to record — the derived
    // predicate is always false, so this used to collapse to the plain streak
    // for everyone.
    const manual = (d: string) => isManualGraceDay(d, { from: graceFrom, until: graceUntil });

    if (periods.length === 0) {
      if (!graceFrom || !graceUntil) return (h: Habit) => currentStreak(h);
      return (h: Habit) => currentStreak(h, { isGraceDay: manual });
    }

    const avgCycle = averageCycleLength(periods);
    const avgPeriod = averagePeriodLength(periods);
    const isGraceDay = (d: string) =>
      phaseOnDate(d, periods, avgCycle, avgPeriod) === 'menstrual' || manual(d);
    return (h: Habit) => currentStreak(h, { isGraceDay });
  }, [periods, graceFrom, graceUntil]);
}
