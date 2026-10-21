import { useAppDayStore } from '@/store/appDayStore';
import { useAuthStore } from '@/store/authStore';
import { useDailyStateStore } from '@/store/dailyStateStore';
import { useDayContextStore } from '@/store/dayContextStore';
import { useEventsStore } from '@/store/eventsStore';
import { useHabitsStore } from '@/store/habitsStore';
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
  demoMoodCheckIns,
  demoMorning,
  demoProfile,
  demoReflections,
  demoRitualSkips,
  demoRoutines,
  demoTasks,
} from './demoSeed';

export function activateDemo() {
  // Settings changed in the demo stay in memory: nothing it renames or adds
  // reaches the device's cache, or an account signed into afterwards.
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
  useEventsStore.setState({ events: demoEvents, loaded: true });
}
