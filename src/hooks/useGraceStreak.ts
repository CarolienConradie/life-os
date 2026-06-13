import { useMemo } from 'react';

import { useCycleStore, selectSortedPeriods } from '@/store/cycleStore';
import { currentStreak, averageCycleLength, averagePeriodLength, phaseOnDate } from '@/utils';
import type { Habit } from '@/types';

/**
 * Returns a streak function that forgives period days — a habit's run isn't
 * broken by resting through your period. Falls back to the plain forgiving
 * streak when there's no cycle history to draw on.
 */
export function useGraceStreak(): (habit: Habit) => number {
  const periods = useCycleStore(selectSortedPeriods);
  return useMemo(() => {
    if (periods.length === 0) return (h: Habit) => currentStreak(h);
    const avgCycle = averageCycleLength(periods);
    const avgPeriod = averagePeriodLength(periods);
    const isGraceDay = (d: string) => phaseOnDate(d, periods, avgCycle, avgPeriod) === 'menstrual';
    return (h: Habit) => currentStreak(h, { isGraceDay });
  }, [periods]);
}
