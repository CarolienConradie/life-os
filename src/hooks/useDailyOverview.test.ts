import { renderHook } from '@testing-library/react-native';

jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

import { useHabitsStore } from '@/store/habitsStore';
import { useTodayStore } from '@/store/todayStore';
import type { Habit } from '@/types';
import { addDays, dayCount, habitsForDay } from '@/utils';

import { useDailyOverview } from './useDailyOverview';

const TODAY = '2026-10-14'; // a Wednesday

function habit(id: string, over: Partial<Habit> = {}): Habit {
  return {
    id,
    userId: 'u',
    name: id,
    icon: 'water-outline',
    color: '#000',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: new Date('2026-09-01T08:00:00').toISOString(),
    updatedAt: new Date('2026-09-01T08:00:00').toISOString(),
    ...over,
  } as Habit;
}

function count(habits: Habit[]) {
  useHabitsStore.setState({ habits });
  const { habitsCompleted, habitsTarget } = renderHook(() => useDailyOverview()).result.current;
  return { done: habitsCompleted, of: habitsTarget };
}

beforeEach(() => useTodayStore.setState({ date: TODAY }));
afterEach(() => useHabitsStore.setState({ habits: [] }));

describe("the day's habit count", () => {
  it('leaves out a habit that starts tomorrow', () => {
    const habits = [
      habit('kept', { completedDates: [TODAY] }),
      habit('open'),
      habit('tomorrow', { startDate: addDays(TODAY, 1) }),
    ];
    expect(count(habits)).toEqual({ done: 1, of: 2 });
  });

  it('counts a habit from the day it starts', () => {
    expect(count([habit('today', { startDate: TODAY })])).toEqual({ done: 0, of: 1 });
  });

  it('is the number the Habits tab shows, whatever state the habits are in', () => {
    const habits = [
      habit('kept', { completedDates: [TODAY] }),
      habit('open'),
      habit('skipped', {
        skips: [{ date: TODAY, keepStreak: true, createdAt: `${TODAY}T08:00:00.000Z` }],
      }),
      habit('tomorrow', { startDate: addDays(TODAY, 1) }),
      habit('finished', { endDate: addDays(TODAY, -1) }),
      habit('another day', { cadence: 'specificDays', scheduleDays: [1] }),
      habit('weekly', { cadence: 'weekly', targetPerPeriod: 2, completedDates: [TODAY] }),
      habit('breaking', { kind: 'quit' }),
      habit('archived', { archived: true }),
    ];
    const tab = dayCount(habitsForDay(habits, TODAY));
    expect(count(habits)).toEqual({ done: tab.done, of: tab.of });
    expect(tab).toEqual({ done: 1, of: 3, skipped: 1 });
  });
});
