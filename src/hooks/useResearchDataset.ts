import { useMemo } from 'react';

import { useAppDayStore } from '@/store/appDayStore';
import { useAuthStore } from '@/store/authStore';
import { useDailyStateStore } from '@/store/dailyStateStore';
import { useDayContextStore } from '@/store/dayContextStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useHealthStore } from '@/store/healthStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import { buildResearchDataset, type ResearchDatasetInput } from '@/utils';

/**
 * Gathers every slice the research dataset needs and memoises the build.
 *
 * Deliberately separate from `useInsights`: that hook feeds the product's
 * analytics (which embed a composite score and product-facing assumptions), and
 * the two must not be allowed to drift into each other. This one returns raw
 * measured columns and nothing else.
 */
export function useResearchDataset(days: number) {
  const state = useDailyStateStore((s) => s.entries);
  const mornings = useMorningStore((s) => s.entries);
  const reflections = useReflectionStore((s) => s.reflections);
  const moods = useMoodCheckInStore((s) => s.checkIns);
  const habits = useHabitsStore((s) => s.habits);
  const routines = useRoutinesStore((s) => s.routines);
  const tasks = useTasksStore((s) => s.tasks);
  const context = useDayContextStore((s) => s.items);
  const ritualSkips = useRitualSkipStore((s) => s.skips);
  const appDays = useAppDayStore((s) => s.days);
  const health = useHealthStore((s) => s.days);
  // Retired slice: present in the cache for historical days, never written now.
  // Re-derive on day rollover, not just on data change.
  const today = useToday();
  // The study has two participants. Tagging every row with the account it came
  // from is what lets the two exports be pooled without losing whose day is
  // whose, and RLS plus the client-side build mean an export can only ever
  // contain the signed-in subject's own rows.
  const subjectId = useAuthStore((s) => s.session?.user.id ?? s.profile?.id ?? null);

  return useMemo(() => {
    const input: ResearchDatasetInput = {
      state,
      mornings,
      reflections,
      moods,
      habits,
      routines,
      tasks,
      context,
      ritualSkips,
      appDays,
      health,
      subjectId,
    };
    return { input, rows: buildResearchDataset(input, days, today) };
  }, [
    state,
    mornings,
    reflections,
    moods,
    habits,
    routines,
    tasks,
    context,
    ritualSkips,
    appDays,
    health,
    subjectId,
    days,
    today,
  ]);
}
