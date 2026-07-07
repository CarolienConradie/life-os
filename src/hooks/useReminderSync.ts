import { useEffect } from 'react';

import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useWellnessStore } from '@/store/wellnessStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useCycleStore } from '@/store/cycleStore';
import { reminderScheduler } from '@/services/reminderScheduler';

/**
 * Keeps scheduled reminders reconciled with the user's data and preferences.
 * Re-syncs (debounced) whenever the reminder prefs, habits or routines change —
 * reading the latest check-in / reflection history at sync time so adaptive
 * times stay current without re-running on every journal entry.
 */
export function useReminderSync() {
  const status = useAuthStore((s) => s.status);
  const hydrated = useSettingsStore((s) => s.hydrated);
  const prefs = useSettingsStore((s) => s.reminders);
  const habits = useHabitsStore((s) => s.habits);
  const routines = useRoutinesStore((s) => s.routines);
  const tasks = useTasksStore((s) => s.tasks);
  const periods = useCycleStore((s) => s.periods);

  useEffect(() => {
    if (status !== 'authenticated' || !hydrated) return;
    const timer = setTimeout(() => {
      void reminderScheduler.sync({
        prefs,
        habits,
        routines,
        tasks,
        periods,
        checkIns: useWellnessStore.getState().checkIns,
        reflections: useReflectionStore.getState().reflections,
      });
    }, 1200);
    return () => clearTimeout(timer);
  }, [status, hydrated, prefs, habits, routines, tasks, periods]);
}
