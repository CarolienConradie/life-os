import { useEffect } from 'react';

import { useAuthStore } from '@/store/authStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useJournalStore } from '@/store/journalStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useValuesStore } from '@/store/valuesStore';

/**
 * Loads data slices once the user is authenticated.
 *
 * Split into two waves so the Dashboard's first paint isn't fighting for the
 * main thread with stores it doesn't render:
 *
 *   - **Eager**: the essentials the Dashboard reads on first paint (tasks,
 *     habits, routines, morning, reflection, values, settings-derived nudges).
 *   - **Deferred**: the lighter slices (mood, events), kicked off after an idle
 *     beat so their cache reads don't race the initial render. If a screen
 *     mounts before the deferred wave fires, its own `load()` call still
 *     catches it (every store is idempotent via `loaded`).
 */
export function useBootstrapData() {
  const status = useAuthStore((s) => s.status);

  useEffect(() => {
    if (status !== 'authenticated') return;

    // Eager wave — Dashboard-critical.
    void useValuesStore.getState().load();
    void useTasksStore.getState().load();
    void useHabitsStore.getState().load();
    void useRoutinesStore.getState().load();
    void useMorningStore.getState().load();
    void useReflectionStore.getState().load();
    void useRitualSkipStore.getState().load();

    // Deferred wave — everything else, after the first paint.
    // `setTimeout(_, 0)` is enough on RN; the render commit runs first.
    //
    // The retired modules (goals, wellness, cycle, shopping, medication) are no
    // longer loaded at all: `enabledModules` can never contain them, so the
    // guards that used to gate them here were dead branches. Their stores are
    // untouched in the repo and load on demand if a feature is revived.
    const deferHandle = setTimeout(() => {
      // Mood check-ins power the dashboard mood chip and the profile stats.
      // (`eventsStore` is no longer loaded here — its only consumer was the
      // retired Daily Overview screen.)
      void useMoodCheckInStore.getState().load();
      void useJournalStore.getState().load();
    }, 0);

    return () => clearTimeout(deferHandle);
  }, [status]);
}
