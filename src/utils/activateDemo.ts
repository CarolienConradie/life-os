import { useAuthStore } from '@/store/authStore';
import { useCycleStore } from '@/store/cycleStore';
import { useGoalsStore } from '@/store/goalsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useValuesStore } from '@/store/valuesStore';
import { useWellnessStore } from '@/store/wellnessStore';

import {
  demoGoals,
  demoHabits,
  demoMorning,
  demoPeriods,
  demoProfile,
  demoReflections,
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
}
