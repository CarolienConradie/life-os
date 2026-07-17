import { useEffect } from 'react';

import { useAuthStore } from '@/store/authStore';
import { useCycleStore } from '@/store/cycleStore';
import { useEventsStore } from '@/store/eventsStore';
import { useGoalsStore } from '@/store/goalsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMedicationStore } from '@/store/medicationStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useShoppingStore } from '@/store/shoppingStore';
import { useTasksStore } from '@/store/tasksStore';
import { useValuesStore } from '@/store/valuesStore';
import { useWellnessStore } from '@/store/wellnessStore';

/**
 * Loads data slices once the user is authenticated.
 *
 * Split into two waves so the Dashboard's first paint isn't fighting for the
 * main thread with stores it doesn't render:
 *
 *   - **Eager**: the essentials the Dashboard reads on first paint (tasks,
 *     habits, routines, morning, reflection, values, settings-derived nudges).
 *   - **Deferred**: opt-in modules (goals, wellness, cycle, mood, shopping,
 *     medication). Kicked off after an idle beat so their cache reads don't
 *     race the initial render. If the user opens one of these tabs before the
 *     deferred wave has fired, the screen's own `load()` call still catches it
 *     (every store is idempotent via `loaded`).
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

    // Deferred wave — everything else, after the first paint.
    // `setTimeout(_, 0)` is enough on RN; the render commit runs first.
    const deferHandle = setTimeout(() => {
      const enabled = useSettingsStore.getState().enabledModules;
      // Only load stores whose module is actually enabled. Disabled modules
      // don't render anywhere, so touching AsyncStorage for them is waste.
      if (enabled.includes('goals')) void useGoalsStore.getState().load();
      if (enabled.includes('wellness')) void useWellnessStore.getState().load();
      if (enabled.includes('cycle')) void useCycleStore.getState().load();
      if (enabled.includes('shopping')) void useShoppingStore.getState().load();
      if (enabled.includes('medication')) void useMedicationStore.getState().load();
      // Mood check-ins are lightweight and referenced from analytics + quick
      // mood; load them regardless in the deferred wave.
      void useMoodCheckInStore.getState().load();
      // Events are lightweight and always loaded.
      void useEventsStore.getState().load();
    }, 0);

    return () => clearTimeout(deferHandle);
  }, [status]);
}
