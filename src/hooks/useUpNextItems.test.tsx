jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { renderHook } from '@testing-library/react-native';

import { lightTheme } from '@/constants/theme';
import { useHabitsStore } from '@/store/habitsStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useTasksStore } from '@/store/tasksStore';
import type { Task, TaskPriority } from '@/types';
import { addDays, todayISO } from '@/utils';

import { type TimePhase, useUpNextItems } from './useUpNextItems';

const TODAY = todayISO();

function task(id: string, dueDate: string, priority: TaskPriority = 'none'): Task {
  const now = new Date().toISOString();
  return {
    id,
    userId: 'u',
    title: id,
    category: 'personal',
    priority,
    recurrence: 'none',
    dueDate,
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  } as Task;
}

function ids(phase: TimePhase = 'daytime') {
  const { result } = renderHook(() =>
    useUpNextItems({
      phase,
      theme: lightTheme,
      onOpenMorning: jest.fn(),
      onOpenReflection: jest.fn(),
      onOpenTask: jest.fn(),
      onCompleteTask: jest.fn(),
      onOpenHabit: jest.fn(),
      onCompleteHabit: jest.fn(),
      onSkipHabit: jest.fn(),
    }),
  );
  return result.current.map((i) => i.id);
}

beforeEach(() => {
  useTasksStore.setState({ tasks: [], loaded: true });
  useHabitsStore.setState({ habits: [], loaded: true });
  useMorningStore.setState({ entries: [], loaded: true });
  useReflectionStore.setState({ reflections: [], loaded: true });
});

describe('Up next — overdue leads the queue', () => {
  it('puts an overdue task above a higher-priority task due today', () => {
    // The regression: one priority-sorted list meant a high-priority task due
    // today outranked something a week late, which is backwards for a queue
    // whose job is "what needs attention first".
    useTasksStore.setState({
      tasks: [task('today-high', TODAY, 'high'), task('late', addDays(TODAY, -7), 'none')],
      loaded: true,
    });

    expect(ids()).toEqual(['task-late', 'task-today-high']);
  });

  it('puts every overdue task ahead of every non-overdue one', () => {
    useTasksStore.setState({
      tasks: [
        task('today-a', TODAY, 'high'),
        task('late-low', addDays(TODAY, -1), 'low'),
        task('today-b', TODAY, 'medium'),
        task('late-none', addDays(TODAY, -3), 'none'),
      ],
      loaded: true,
    });

    const order = ids();
    const lastOverdue = Math.max(order.indexOf('task-late-low'), order.indexOf('task-late-none'));
    const firstDueToday = Math.min(order.indexOf('task-today-a'), order.indexOf('task-today-b'));
    expect(lastOverdue).toBeLessThan(firstDueToday);
  });

  it('orders overdue by how late, then by priority', () => {
    useTasksStore.setState({
      tasks: [
        task('late-1d-high', addDays(TODAY, -1), 'high'),
        task('late-5d', addDays(TODAY, -5), 'none'),
        task('late-5d-high', addDays(TODAY, -5), 'high'),
      ],
      loaded: true,
    });

    expect(ids()).toEqual(['task-late-5d-high', 'task-late-5d', 'task-late-1d-high']);
  });

  it('still sorts same-day tasks by priority', () => {
    useTasksStore.setState({
      tasks: [task('low', TODAY, 'low'), task('high', TODAY, 'high')],
      loaded: true,
    });

    expect(ids()).toEqual(['task-high', 'task-low']);
  });

  it('puts overdue tasks above the morning ritual', () => {
    useTasksStore.setState({ tasks: [task('late', addDays(TODAY, -2))], loaded: true });

    expect(ids('morning')).toEqual(['task-late', 'morning-ritual']);
  });

  it('keeps the morning ritual above tasks that are merely due today', () => {
    useTasksStore.setState({ tasks: [task('today', TODAY, 'high')], loaded: true });

    expect(ids('morning')).toEqual(['morning-ritual', 'task-today']);
  });

  it('never surfaces an undated task — it is neither due nor overdue', () => {
    // `selectDueOrOverdue` requires a dueDate, so an undated task never reaches
    // this queue at all. Pinned because the overdue split calls `daysBetween`
    // on `task.dueDate`, and a change that let undated tasks through would feed
    // it undefined and read as "0 days late".
    const undated = { ...task('undated', TODAY), dueDate: undefined } as Task;
    useTasksStore.setState({ tasks: [undated, task('late', addDays(TODAY, -1))], loaded: true });

    expect(ids()).toEqual(['task-late']);
  });

  it('leaves the evening reflection last', () => {
    useTasksStore.setState({ tasks: [task('late', addDays(TODAY, -2))], loaded: true });

    expect(ids('evening')).toEqual(['task-late', 'evening-reflection']);
  });
});
