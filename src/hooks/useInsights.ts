import { useMemo } from 'react';

import { useMorningStore } from '@/store/morningStore';
import { useWellnessStore } from '@/store/wellnessStore';
import { useTasksStore } from '@/store/tasksStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useReflectionStore } from '@/store/reflectionStore';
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
  const customAffirmationCount = useAuthStore(
    (s) => s.profile?.customAffirmations.length ?? 0
  );

  return useMemo(() => {
    const input: AnalyticsInput = { morning, checkIns, tasks, habits, reflections };
    return {
      gratitude: gratitudeAnalytics(morning),
      affirmations: { ...affirmationAnalytics(morning), customCount: customAffirmationCount },
      weekly: weeklyReview(input),
      insights: computeInsights(input),
      alignment: lifeAlignmentScore(input),
      trends: trendSeries(input, 14),
      moodProductivity: moodVsProductivity(input),
      gratitudeCounts: gratitudeCountByDate(morning),
    };
  }, [morning, checkIns, tasks, habits, reflections, customAffirmationCount]);
}
