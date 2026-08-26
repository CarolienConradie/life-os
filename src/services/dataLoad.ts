import { useDailyStateStore } from '@/store/dailyStateStore';
import { useDayContextStore } from '@/store/dayContextStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useValuesStore } from '@/store/valuesStore';

/**
 * Pulls every data slice from the server into the local stores.
 *
 * Split into two waves so the Dashboard's first paint isn't fighting for the
 * main thread with stores it doesn't render:
 *
 *   - **Eager**: the essentials the Dashboard reads on first paint (tasks,
 *     habits, routines, morning, reflection, values, settings-derived nudges).
 *   - **Deferred**: the lighter slices (mood, medication), kicked off after an
 *     idle beat so their cache reads don't race the initial render. If a screen
 *     mounts before the deferred wave fires, its own `load()` call still
 *     catches it (every store is idempotent via `loaded`).
 *
 * Every store's `load()` is a last-write-wins merge, so re-running this is safe
 * at any time — including the foreground refresh that converges devices — and
 * never clobbers a local edit the sync queue hasn't pushed yet.
 *
 * The retired modules (goals, wellness, cycle, shopping, medication) are not
 * loaded at all: `enabledModules` can never contain them, so the guards that
 * used to gate them here were dead branches. Their stores are untouched in the
 * repo and load on demand if a feature is revived.
 */
export async function loadAllSlices(): Promise<void> {
  void useValuesStore.getState().load();
  void useTasksStore.getState().load();
  void useHabitsStore.getState().load();
  void useRoutinesStore.getState().load();
  void useMorningStore.getState().load();
  void useReflectionStore.getState().load();
  void useDailyStateStore.getState().load();
  void useRitualSkipStore.getState().load();

  // Deferred wave — everything else, after the first paint.
  // `setTimeout(_, 0)` is enough on RN; the render commit runs first.
  await new Promise<void>((resolve) => {
    setTimeout(() => {
      void useMoodCheckInStore.getState().load();
      void useDayContextStore.getState().load();
      resolve();
    }, 0);
  });
}
