jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { HealthLine } from '@/features/today/HealthLine';
import { useHealthStore } from '@/store/healthStore';
import type { HealthDay } from '@/types';
import { addDays, todayISO } from '@/utils';

import { HealthView } from './HealthView';

const today = todayISO();
const hold = (days: HealthDay[]) =>
  useHealthStore.setState({ days: Object.fromEntries(days.map((d) => [d.date, d])), loaded: true });
const day = (ago: number, metrics: HealthDay['metrics']): HealthDay => ({
  date: addDays(today, -ago),
  metrics,
  workouts: [],
});

describe('HealthView', () => {
  it('offers to connect when nothing has arrived', () => {
    const onSetUp = jest.fn();
    hold([]);
    render(<HealthView windowDays={28} onSetUp={onSetUp} />);
    fireEvent.press(screen.getByText('Connect Apple Health'));
    expect(onSetUp).toHaveBeenCalled();
  });

  it('shows a row only for what was measured, and draws the one tapped', () => {
    hold([1, 2, 3, 4, 5, 6].map((ago) => day(ago, { asleep: 420, deep: 60 })));
    render(<HealthView windowDays={28} onSetUp={jest.fn()} />);

    expect(screen.queryByText('REM sleep')).toBeNull();
    expect(screen.queryByText('Movement')).toBeNull();
    expect(screen.getByText(/^7h on average over 6 days/)).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Deep sleep, 1h on average'));
    expect(screen.getByText(/^1h on average over 6 days/)).toBeTruthy();
  });

  it('says how many more days an average needs', () => {
    hold([day(1, { steps: 8000 }), day(2, { steps: 7000 })]);
    render(<HealthView windowDays={28} onSetUp={jest.fn()} />);
    expect(screen.getByText('2 days so far. The average needs 3 more')).toBeTruthy();
  });
});

it('says how far off an average could be, in minutes for a clock time', () => {
  hold(
    Array.from({ length: 12 }, (_, i) =>
      day(i, { asleep: 400 + (i % 3) * 30, bedtime: -60 + (i % 3) * 20 }),
    ),
  );
  render(<HealthView windowDays={28} onSetUp={jest.fn()} />);
  expect(screen.getByText(/^7h 10m on average over 12 days, give or take \d+m$/)).toBeTruthy();

  fireEvent.press(screen.getByText('Fell asleep'));
  expect(screen.getByText(/^23:20 on average over 12 days, give or take \d+m$/)).toBeTruthy();
});

describe('HealthLine', () => {
  it('says what today has, and nothing without it', () => {
    hold([day(0, { asleep: 432, steps: 3100 })]);
    const { rerender, toJSON } = render(<HealthLine today={today} onOpen={jest.fn()} />);
    expect(screen.getByText(`Slept 7h 12m · ${(3100).toLocaleString()} steps so far`)).toBeTruthy();

    rerender(<HealthLine today={addDays(today, 1)} onOpen={jest.fn()} />);
    expect(toJSON()).toBeNull();
  });
});
