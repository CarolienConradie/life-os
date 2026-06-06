import { useMemo } from 'react';

import { useMorningStore } from '@/store/morningStore';
import { useWellnessStore } from '@/store/wellnessStore';
import { useTasksStore } from '@/store/tasksStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useGoalsStore } from '@/store/goalsStore';
import { useValuesStore, selectOrderedValues } from '@/store/valuesStore';
import { useAuthStore } from '@/store/authStore';
import {
  gratitudeAnalytics,
  affirmationAnalytics,
  weeklyReview,
  computeInsights,
  lifeAlignmentScore,
  trendSeries,
  moodVsProductivity,
  gratitudeCountByDate,
  type AnalyticsInput,
} from '@/utils/insights';

/**
 * Gathers every slice the analytics engine needs and memoises the derived
 * gratitude / affirmation / weekly / correlation outputs. Recomputes only when
 * a source store changes, so review screens stay live without re-deriving on
 * every render.
 */
export function useInsights() {
  const morning = useMorningStore((s) => s.entries);
  const checkIns = useWellnessStore((s) => s.checkIns);
  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  const reflections = useReflectionStore((s) => s.reflections);
  const goals = useGoalsStore((s) => s.goals);
  const values = useValuesStore(selectOrderedValues);
  const customAffirmationCount = useAuthStore(
    (s) => s.profile?.customAffirmations.length ?? 0
  );

  return useMemo(() => {
    const input: AnalyticsInput = { morning, checkIns, tasks, habits, reflections, goals, values };
    // Distinct days the user has logged *anything* reflective — drives the
    // "warming up" states so day 1 never looks empty or broken.
    const trackedDays = new Set<string>([
      ...morning.map((m) => m.date),
      ...checkIns.map((c) => c.date),
      ...reflections.map((r) => r.date),
    ]);
    return {
      gratitude: gratitudeAnalytics(morning),
      affirmations: { ...affirmationAnalytics(morning), customCount: customAffirmationCount },
      weekly: weeklyReview(input),
      insights: computeInsights(input),
      alignment: lifeAlignmentScore(input),
      trends: trendSeries(input, 14),
      moodProductivity: moodVsProductivity(input),
      gratitudeCounts: gratitudeCountByDate(morning),
      daysTracked: trackedDays.size,
    };
  }, [morning, checkIns, tasks, habits, reflections, goals, values, customAffirmationCount]);
}
