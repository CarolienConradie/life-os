import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import type { Habit } from '@/types';
import { addDays, formatDate, todayISO } from '@/utils';

import { HabitHeatmap } from './HabitHeatmap';

/** The heatmap as the way into a past day: what opens, and what each day says. */

const today = todayISO();
/** A stored instant for a local wall-clock time, so its local day is the same in every zone. */
const at = (dateTime: string) => new Date(dateTime).toISOString();

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    userId: 'u',
    name: 'Walk',
    icon: 'walk-outline',
    color: '#6E8B6E',
    category: 'movement',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: at(`${addDays(today, -40)}T08:00:00`),
    updatedAt: `${today}T08:00:00.000Z`,
    ...over,
  } as Habit;
}

describe('HabitHeatmap', () => {
  it('opens a past day when it is tapped', () => {
    const onDayPress = jest.fn();
    const lastWeek = addDays(today, -7);
    render(<HabitHeatmap habit={habit({ completedDates: [lastWeek] })} onDayPress={onDayPress} />);
    fireEvent.press(screen.getByLabelText(`${formatDate(lastWeek)}: logged`));
    expect(onDayPress).toHaveBeenCalledWith(lastWeek);
  });

  it('tells a screen reader a day has a note, which its look does not show', () => {
    const lastWeek = addDays(today, -7);
    render(
      <HabitHeatmap
        habit={habit({ completedDates: [lastWeek], notes: { [lastWeek]: 'Rain, still went' } })}
        onDayPress={jest.fn()}
      />,
    );
    expect(screen.getByLabelText(`${formatDate(lastWeek)}: logged, with a note`)).toBeTruthy();
  });

  it('says a day the habit is not scheduled on is not due, not blank', () => {
    // Today's weekday only, so yesterday is never due.
    const weekday = new Date(`${today}T00:00:00`).getDay();
    render(
      <HabitHeatmap
        habit={habit({ cadence: 'specificDays', scheduleDays: [weekday] })}
        onDayPress={() => {}}
      />,
    );
    expect(screen.getByLabelText(`${formatDate(addDays(today, -1))}: not due`)).toBeTruthy();
    expect(screen.getByText('Not due')).toBeTruthy();
  });

  it('offers no day before the habit existed', () => {
    render(<HabitHeatmap habit={habit()} onDayPress={() => {}} />);
    expect(
      screen.queryByLabelText(`${formatDate(addDays(today, -41))}: nothing recorded`),
    ).toBeNull();
    expect(
      screen.getByLabelText(`${formatDate(addDays(today, -39))}: nothing recorded`),
    ).toBeTruthy();
  });

  it('pages back to earlier weeks only while the habit existed', () => {
    render(<HabitHeatmap habit={habit({ createdAt: at(`${addDays(today, -200)}T08:00:00`) })} />);
    const earlier = screen.getByLabelText('Earlier weeks');
    fireEvent.press(earlier);
    fireEvent.press(earlier);
    // Two pages back is 26–39 weeks ago; a habit 200 days old has nothing earlier.
    expect(screen.getByLabelText('Earlier weeks').props.accessibilityState).toEqual({
      disabled: true,
    });
  });

  it('is read-only without a handler', () => {
    render(<HabitHeatmap habit={habit()} />);
    expect(screen.queryByText(/^Tap a day/)).toBeNull();
  });
});
