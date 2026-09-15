import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { reminderScheduler } from '@/services/reminderScheduler';
import { useAuthStore } from '@/store/authStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { localTimezone } from '@/utils';

/**
 * Keeps scheduled reminders reconciled with the user's data and preferences.
 * Re-syncs (debounced) whenever the reminder prefs, habits or routines change —
 * reading the latest check-in / reflection history at sync time so adaptive
 * times stay current without re-running on every mood check-in.
 *
 * Also re-syncs when the app returns to the foreground in a different timezone.
 * Daily and weekly reminders follow the wall clock on their own, but a task's
 * one-off reminder is an absolute instant: scheduled for 09:00 in Johannesburg,
 * it would fire at 08:00 after a flight to London until something else changed.
 */
export function useReminderSync() {
  const status = useAuthStore((s) => s.status);
  const hydrated = useSettingsStore((s) => s.hydrated);
  const prefs = useSettingsStore((s) => s.reminders);
  const habits = useHabitsStore((s) => s.habits);
  const routines = useRoutinesStore((s) => s.routines);
  const tasks = useTasksStore((s) => s.tasks);
  const [timezone, setTimezone] = useState(localTimezone);

  useEffect(() => {
    // Setting the same zone again does not re-render, so an ordinary return to
    // the app costs nothing.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setTimezone(localTimezone());
    });
    return () => sub.remove();
  }, []);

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
  }, [status, hydrated, prefs, habits, routines, tasks, timezone]);
}
