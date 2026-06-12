import { useEffect } from 'react';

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

/**
 * Loads every data slice once the user is authenticated. Stores paint from
 * cache immediately, then reconcile with Supabase — so mounting this high in
 * the app tree means the dashboard is never empty on a warm start.
 */
export function useBootstrapData() {
  const status = useAuthStore((s) => s.status);

  useEffect(() => {
    if (status !== 'authenticated') return;
    void useValuesStore.getState().load();
    void useTasksStore.getState().load();
    void useHabitsStore.getState().load();
    void useRoutinesStore.getState().load();
    void useGoalsStore.getState().load();
    void useWellnessStore.getState().load();
    void useMorningStore.getState().load();
    void useReflectionStore.getState().load();
    void useCycleStore.getState().load();
  }, [status]);
}
