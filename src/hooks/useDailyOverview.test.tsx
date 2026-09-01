jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { renderHook } from '@testing-library/react-native';

import { useHabitsStore } from '@/store/habitsStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useWellnessStore } from '@/store/wellnessStore';
import type { Habit, Task } from '@/types';
import { addDays, todayISO } from '@/utils';

import { useDailyOverview } from './useDailyOverview';

const TODAY = todayISO();

function task(id: string, over: Partial<Task> = {}): Task {
  const now = new Date().toISOString();
  return {
    id,
    userId: 'u',
    title: id,
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    dueDate: TODAY,
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    ...over,
  } as Task;
}

function habit(id: string, over: Partial<Habit> = {}): Habit {
  const now = new Date().toISOString();
  return {
    id,
    userId: 'u',
    name: id,
    icon: 'star-outline',
    color: '#000',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    archived: false,
    createdAt: now,
    updatedAt: now,
    ...over,
  } as Habit;
}

function overview() {
  return renderHook(() => useDailyOverview()).result.current;
}

beforeEach(() => {
  useTasksStore.setState({ tasks: [], loaded: true });
  useHabitsStore.setState({ habits: [], loaded: true });
  useRoutinesStore.setState({ routines: [], loaded: true });
  useWellnessStore.setState({ checkIns: [], loaded: true });
  useReflectionStore.setState({ reflections: [], loaded: true });
});

// The headline counts and the "Today's tasks" card are one number seen twice.
// They drifted apart before because each filtered the task list its own way.
describe('the glance counts and the Today card agree', () => {
  it('counts open tasks due today or earlier', () => {
    useTasksStore.setState({
      tasks: [
        task('today'),
        task('overdue', { dueDate: addDays(TODAY, -3) }),
        task('later', { dueDate: addDays(TODAY, 4) }),
      ],
    });

    expect(overview().tasksDue).toBe(2);
    expect(overview().tasksCompleted).toBe(0);
  });

  it('leaves a task set aside for today out of both halves', () => {
    useTasksStore.setState({
      tasks: [
        task('open'),
        // A skip rolls the due date forward, but the occurrence it was skipped
        // for is still today's — the card shows it, marked skipped, and the
        // count treats it as handled rather than as work still waiting.
        task('skipped', {
          recurrence: 'daily',
          dueDate: addDays(TODAY, 1),
          completionLog: [
            { date: TODAY, status: 'skipped', completedAt: `${TODAY}T08:40:00.000Z` },
          ],
        }),
      ],
    });

    const { tasksDue, tasksCompleted } = overview();
    expect(tasksDue).toBe(1);
    expect(tasksCompleted).toBe(0);
  });

  it('counts a missed occurrence as handled too, not as still due', () => {
    useTasksStore.setState({
      tasks: [
        task('missed', {
          recurrence: 'daily',
          completionLog: [{ date: TODAY, status: 'missed', completedAt: `${TODAY}T23:59:00.000Z` }],
        }),
      ],
    });

    expect(overview().tasksDue).toBe(0);
  });

  it('counts a recurring task finished today as done, not as due again', () => {
    // Completing a daily task rolls its due date to the next day, which for a
    // daily task can land back on today; without the log it would read as both
    // done and still waiting.
    useTasksStore.setState({
      tasks: [
        task('daily', {
          recurrence: 'daily',
          completionLog: [
            { date: TODAY, status: 'completed', completedAt: `${TODAY}T09:00:00.000Z` },
          ],
        }),
      ],
    });

    const { tasksDue, tasksCompleted } = overview();
    expect(tasksDue).toBe(0);
    expect(tasksCompleted).toBe(1);
  });

  it('counts a task completed today that was due earlier', () => {
    useTasksStore.setState({
      tasks: [
        task('catch-up', {
          dueDate: addDays(TODAY, -2),
          completed: true,
          completedAt: `${TODAY}T11:00:00.000Z`,
        }),
      ],
    });

    const { tasksDue, tasksCompleted } = overview();
    expect(tasksDue).toBe(0);
    expect(tasksCompleted).toBe(1);
  });
});

// Same rule on the other half of the glance: the denominator is today's
// habits, not every habit on the books.
describe('the glance counts and the habits card agree', () => {
  it('counts only habits scheduled for today', () => {
    // A day of the week that is never today, whenever the suite runs.
    const notToday = (new Date(`${TODAY}T00:00:00`).getDay() + 3) % 7;
    useHabitsStore.setState({
      habits: [
        habit('daily'),
        habit('other-day', { cadence: 'specificDays', scheduleDays: [notToday] }),
      ],
    });

    expect(overview().habitsTarget).toBe(1);
  });

  it('leaves a habit skipped today out of both halves', () => {
    useHabitsStore.setState({
      habits: [
        habit('kept', { completedDates: [TODAY] }),
        habit('set-aside', {
          skips: [{ date: TODAY, keepStreak: true, createdAt: `${TODAY}T20:00:00.000Z` }],
        }),
      ],
    });

    const { habitsTarget, habitsCompleted } = overview();
    expect(habitsTarget).toBe(1);
    expect(habitsCompleted).toBe(1);
  });
});
