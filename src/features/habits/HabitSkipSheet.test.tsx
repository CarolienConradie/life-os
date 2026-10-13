import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useHabitsStore } from '@/store/habitsStore';
import type { Habit } from '@/types';
import { addDays, completionsOn, formatDate, todayISO } from '@/utils';

import { HabitSkipSheet } from './HabitSkipSheet';

/** The "…" sheet acts on the day it was opened for, and offers what a
 *  long-press offers to people who can't long-press. */

const today = todayISO();
const lastWeek = addDays(today, -7);

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    userId: 'u',
    name: 'Drink water',
    icon: 'water-outline',
    color: '#5E7A6A',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 8,
    completedDates: [lastWeek, lastWeek, lastWeek],
    reminderEnabled: false,
    archived: false,
    createdAt: `${addDays(today, -60)}T08:00:00.000Z`,
    updatedAt: `${today}T08:00:00.000Z`,
    ...over,
  } as Habit;
}

beforeEach(() => {
  useHabitsStore.setState({ habits: [habit()], loaded: true });
});

describe('HabitSkipSheet', () => {
  it('names the day it was opened for, not today', () => {
    render(<HabitSkipSheet habit={habit()} date={lastWeek} onClose={() => {}} />);
    expect(screen.getByText(`Mark ${formatDate(lastWeek)} done`)).toBeTruthy();
    expect(screen.queryByText('Mark today done')).toBeNull();
  });

  it('takes one off that day for a multi-count habit', async () => {
    const onClose = jest.fn();
    render(<HabitSkipSheet habit={habit()} date={lastWeek} onClose={onClose} />);
    expect(screen.getByText('3 of 8 so far')).toBeTruthy();
    fireEvent.press(screen.getByText('Take one off'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(completionsOn(useHabitsStore.getState().habits[0]!, lastWeek)).toBe(2);
  });

  it('completes that day to its target, not today', async () => {
    render(<HabitSkipSheet habit={habit()} date={lastWeek} onClose={() => {}} />);
    fireEvent.press(screen.getByText('Complete'));
    await waitFor(() =>
      expect(completionsOn(useHabitsStore.getState().habits[0]!, lastWeek)).toBe(8),
    );
    expect(completionsOn(useHabitsStore.getState().habits[0]!, today)).toBe(0);
  });

  it('offers no "take one off" for a once-a-day habit', () => {
    render(
      <HabitSkipSheet
        habit={habit({ targetPerPeriod: 1, completedDates: [lastWeek] })}
        date={lastWeek}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByText('Take one off')).toBeNull();
  });
});
