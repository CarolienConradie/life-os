import { useMemo } from 'react';

import { useHabitsStore } from '@/store/habitsStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { routineProgress, useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useWellnessStore } from '@/store/wellnessStore';
import type { DailyOverview } from '@/types';
import { bucketTasksForDay, isHabitDueOn, isPeriodComplete, skipOn, todayISO } from '@/utils';

/**
 * Single derived snapshot of "today" used by the dashboard. Recomputes from the
 * source stores whenever any of them change, so the overview stays live.
 */
export function useDailyOverview(): DailyOverview {
  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  const routines = useRoutinesStore((s) => s.routines);
  const checkIns = useWellnessStore((s) => s.checkIns);
  const reflections = useReflectionStore((s) => s.reflections);

  return useMemo(() => {
    const today = todayISO();
    // A skipped habit is *handled*, not outstanding — so it leaves both halves
    // of the count, the way Up next and the habits card already treat it.
    // Counting it in the denominator alone made skipping look like falling
    // behind: the ring dropped and "9/25" stayed 25, which is the opposite of
    // what the escape hatch is for.
    //
    // Scoped to habits actually *scheduled* today, the way the habits card
    // counts them. Counting every tracked habit put a weekly habit that isn't
    // due until Saturday into today's denominator, so the glance read "4/7"
    // over a card reading "4 of 6 done".
    const activeHabits = habits.filter(
      (h) => !h.archived && isHabitDueOn(h, today) && !skipOn(h, today),
    );
    const habitsCompleted = activeHabits.filter((h) => isPeriodComplete(h, today)).length;
    // Tasks come from the same buckets the Today card and the Tasks tab read,
    // so the headline number and the list underneath it cannot disagree. This
    // used to filter inline — `!completed && !isCompletedToday && dueDate <=
    // today` — which was a fourth definition of "today's list" and counted
    // rows the card had already settled: a task set aside for today still
    // showed as due, so the hero read "1/8" above a card reading "1 of 5
    // done · 2 skipped".
    const { open, done } = bucketTasksForDay(tasks, today);
    const activeRoutines = routines.filter((r) => r.active);
    const routinesCompleted = activeRoutines.filter(
      (r) => r.steps.length > 0 && routineProgress(r) >= 1,
    ).length;

    return {
      date: today,
      // Skipped tasks are in neither half, the same rule the habits count and
      // the card's caption follow: a day you decided not to do something is
      // handled, not outstanding.
      tasksDue: open.length,
      tasksCompleted: done.length,
      // The number of habits you actually track — not the onboarding goal, so
      // an empty habit list reads 0, never a phantom target.
      habitsTarget: activeHabits.length,
      habitsCompleted,
      routinesActive: activeRoutines.length,
      routinesCompleted,
      wellnessLoggedToday: checkIns.some((c) => c.date === today),
      reflectionLoggedToday: reflections.some((r) => r.date === today),
    };
  }, [tasks, habits, routines, checkIns, reflections]);
}
