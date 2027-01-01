import type { StoreApi } from 'zustand';

import { cache } from '@/services/storage';
import { useAppDayStore } from '@/store/appDayStore';
import { registerDemoExit, useAuthStore } from '@/store/authStore';
import { useDailyStateStore } from '@/store/dailyStateStore';
import { useDayContextStore } from '@/store/dayContextStore';
import { useEventsStore } from '@/store/eventsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useHealthStore } from '@/store/healthStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';

import {
  demoAppDays,
  demoDailyState,
  demoDayContext,
  demoEvents,
  demoHabits,
  demoHealth,
  demoMoodCheckIns,
  demoMorning,
  demoProfile,
  demoReflections,
  demoRitualSkips,
  demoRoutines,
  demoTasks,
} from './demoSeed';

/** Back to how it was before anything was loaded into it. */
const empty = <T>(store: StoreApi<T>) => store.setState(store.getInitialState(), true);

/**
 * Out of the demo, either way: signed out of, or a real account signing in
 * over it (see `registerDemoExit`). Its rows carry real ids, so any left in a
 * store was read by that account's `load()` as one of its own the server had
 * not received yet, and uploaded.
 */
function leaveDemo() {
  empty(useTasksStore);
  empty(useHabitsStore);
  empty(useRoutinesStore);
  empty(useMorningStore);
  empty(useReflectionStore);
  empty(useDailyStateStore);
  empty(useMoodCheckInStore);
  empty(useDayContextStore);
  empty(useRitualSkipStore);
  empty(useAppDayStore);
  empty(useHealthStore);
  empty(useEventsStore);
  useSettingsStore.getState().leaveDemo();
  cache.memoryOnly(false);
}

export function activateDemo() {
  // The demo lives in memory: nothing it seeds or changes reaches the device,
  // so a reload part-way through leaves nothing behind, and leaving it empties
  // what it seeded. Settings it renames or adds go back to what they were.
  cache.memoryOnly(true);
  registerDemoExit(leaveDemo);
  useSettingsStore.getState().enterDemo();
  useAuthStore.setState({
    status: 'authenticated',
    session: null,
    profile: demoProfile,
    error: null,
    busy: false,
  });

  useTasksStore.setState({ tasks: demoTasks, loaded: true });
  useHabitsStore.setState({ habits: demoHabits, loaded: true });
  useRoutinesStore.setState({ routines: demoRoutines, loaded: true });
  useMorningStore.setState({ entries: demoMorning, loaded: true });
  useReflectionStore.setState({ reflections: demoReflections, loaded: true });

  // The instrument layer. Without these the demo can show the daily loop but
  // not the half of the product that reads it back: History has no record,
  // the baseline dashboard's coverage panel has nothing to divide, and every
  // finding on Analytics sits below its evidence gate.
  useDailyStateStore.setState({ entries: demoDailyState, loaded: true });
  useMoodCheckInStore.setState({ checkIns: demoMoodCheckIns, loaded: true });
  useDayContextStore.setState({ items: demoDayContext, loaded: true });
  useRitualSkipStore.setState({ skips: demoRitualSkips, loaded: true });
  // What the app knew about each day apart from its content: four days it was
  // never opened, three closed as having nothing to log. Without it the coverage
  // finding can count blank days but not say what they were.
  useAppDayStore.setState({ days: demoAppDays, loaded: true });
  useHealthStore.setState({ days: demoHealth, loaded: true });
  useEventsStore.setState({ events: demoEvents, loaded: true });
}

/**
 * Back to the demo as it opened: what the visitor changed goes, the seed comes
 * back. The public demo build's stand-in for "Sign out", which has no account
 * to leave and must not land on a sign-in screen it has no use for.
 */
export function resetDemo() {
  leaveDemo();
  activateDemo();
}
