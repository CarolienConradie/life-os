import { useAuthStore } from '@/store/authStore';
import { useValuesStore } from '@/store/valuesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useGoalsStore } from '@/store/goalsStore';
import { useWellnessStore } from '@/store/wellnessStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useCycleStore } from '@/store/cycleStore';
import {
  demoProfile,
  demoValues,
  demoTasks,
  demoHabits,
  demoRoutines,
  demoGoals,
  demoWellness,
  demoMorning,
  demoReflections,
  demoPeriods,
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
