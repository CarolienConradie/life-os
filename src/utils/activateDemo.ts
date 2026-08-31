import { useAuthStore } from '@/store/authStore';
import { useCycleStore } from '@/store/cycleStore';
import { useDailyStateStore } from '@/store/dailyStateStore';
import { useDayContextStore } from '@/store/dayContextStore';
import { useEventsStore } from '@/store/eventsStore';
import { useGoalsStore } from '@/store/goalsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRitualSkipStore } from '@/store/ritualSkipStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useValuesStore } from '@/store/valuesStore';
import { useWellnessStore } from '@/store/wellnessStore';

import {
  demoDailyState,
  demoDayContext,
  demoEvents,
  demoGoals,
  demoHabits,
  demoMoodCheckIns,
  demoMorning,
  demoPeriods,
  demoProfile,
  demoReflections,
  demoRitualSkips,
  demoRoutines,
  demoTasks,
  demoValues,
  demoWellness,
} from './demoSeed';

export function activateDemo() {
  useAuthStore.setState({
    status: 'authenticated',
    session: null,
    profile: demoProfile,
    error: null,
    busy: false,
  });

  useValuesStore.setState({ values: demoValues, loaded: true });
  useTasksStore.setState({ tasks: demoTasks, loaded: true });
  useHabitsStore.setState({ habits: demoHabits, loaded: true });
  useRoutinesStore.setState({ routines: demoRoutines, loaded: true });
  useGoalsStore.setState({ goals: demoGoals, loaded: true });
  useWellnessStore.setState({ checkIns: demoWellness, loaded: true });
  useMorningStore.setState({ entries: demoMorning, loaded: true });
  useReflectionStore.setState({ reflections: demoReflections, loaded: true });
  useCycleStore.setState({ periods: demoPeriods, loaded: true });

  // The instrument layer. Without these the demo can show the daily loop but
  // not the half of the product that reads it back: History has no record,
  // the baseline dashboard's coverage panel has nothing to divide, and every
  // finding on Analytics sits below its evidence gate.
  useDailyStateStore.setState({ entries: demoDailyState, loaded: true });
  useMoodCheckInStore.setState({ checkIns: demoMoodCheckIns, loaded: true });
  useDayContextStore.setState({ items: demoDayContext, loaded: true });
  useRitualSkipStore.setState({ skips: demoRitualSkips, loaded: true });
  useEventsStore.setState({ events: demoEvents, loaded: true });
}
