import { useEffect } from 'react';

import { reminderScheduler } from '@/services/reminderScheduler';
import { useAuthStore } from '@/store/authStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';

/**
 * Keeps scheduled reminders reconciled with the user's data and preferences.
 * Re-syncs (debounced) whenever the reminder prefs, habits or routines change —
 * reading the latest check-in / reflection history at sync time so adaptive
 * times stay current without re-running on every mood check-in.
 */
export function useReminderSync() {
  const status = useAuthStore((s) => s.status);
  const hydrated = useSettingsStore((s) => s.hydrated);
  const prefs = useSettingsStore((s) => s.reminders);
  const habits = useHabitsStore((s) => s.habits);
  const routines = useRoutinesStore((s) => s.routines);
  const tasks = useTasksStore((s) => s.tasks);

  useEffect(() => {
    if (status !== 'authenticated' || !hydrated) return;
    const timer = setTimeout(() => {
      void reminderScheduler.sync({
        prefs,
        habits,
        routines,
        tasks,
        checkIns: useMoodCheckInStore.getState().checkIns,
        reflections: useReflectionStore.getState().reflections,
      });
    }, 1200);
    return () => clearTimeout(timer);
  }, [status, hydrated, prefs, habits, routines, tasks]);
}
