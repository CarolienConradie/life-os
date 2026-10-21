jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { useSettingsStore } from '@/store/settingsStore';
import { useTodayStore } from '@/store/todayStore';

import { WeeklyReviewCard } from './WeeklyReviewCard';

const MONDAY = '2026-10-19';

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${MONDAY}T08:00:00`),
    doNotFake: ['nextTick', 'setImmediate'],
  });
  useTodayStore.getState().refresh();
});
afterAll(() => {
  jest.useRealTimers();
});

const setWeek = (weekStartDay: 0 | 1 | 6) =>
  useSettingsStore.setState((s) => ({
    dateTimePrefs: { ...s.dateTimePrefs, weekStartDay },
    lastWeeklyReviewAt: undefined,
    reviewSnoozedUntil: undefined,
  }));

describe('Today’s offer of the weekly review', () => {
  it('shows on the week’s first day, starts it, and can be put off to next week', () => {
    setWeek(1);
    const onStart = jest.fn();
    render(<WeeklyReviewCard onStart={onStart} />);
    fireEvent.press(screen.getByLabelText('Start the weekly review'));
    expect(onStart).toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText('Not this week'));
    expect(useSettingsStore.getState().reviewSnoozedUntil).toBe('2026-10-25');
    expect(screen.queryByText('A new week')).toBeNull();
  });

  it('stays away on any other day of the week', () => {
    setWeek(0);
    render(<WeeklyReviewCard onStart={jest.fn()} />);
    expect(screen.queryByText('A new week')).toBeNull();
  });
});
