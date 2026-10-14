import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { pushService } from '@/services/pushService';
import { pushPlan, reminderScheduler } from '@/services/reminderScheduler';
import { captureException } from '@/services/sentry';
import { useAuthStore } from '@/store/authStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import { localTimezone } from '@/utils';

/**
 * Keeps scheduled reminders reconciled with the user's data and preferences.
 * Re-syncs (debounced) whenever the reminder prefs, habits or routines change —
 * reading the latest check-in / reflection history at sync time so adaptive
 * times stay current without re-running on every mood check-in.
 *
 * On every signed-in device it also uploads the push plan the server sends
 * from, so reminders reach a phone whose app is closed.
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
  // A new day rebuilds the plan too. Reminders are laid down a week ahead, and
  // without this nothing extended that week for someone who opened the app
  // daily but changed no habit: a week on, the reminders simply ran out.
  const today = useToday();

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
      const snapshot = {
        prefs,
        habits,
        routines,
        tasks,
        checkIns: useMoodCheckInStore.getState().checkIns,
        reflections: useReflectionStore.getState().reflections,
      };
      void reminderScheduler.sync(snapshot);
      // The push plan, from the same computation, for the server to send from
      // (migration 0058). Every signed-in device uploads it — a habit done on
      // the laptop takes its reminder off the phone — and an unchanged plan is
      // not sent again. Not in the demo, which has no account to send to.
      if (useAuthStore.getState().session) {
        pushService.uploadPlan(pushPlan(snapshot)).catch((err: unknown) => {
          captureException(err, { where: 'push plan upload' });
        });
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [status, hydrated, prefs, habits, routines, tasks, timezone, today]);
}
