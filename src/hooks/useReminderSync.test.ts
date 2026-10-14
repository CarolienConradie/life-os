import { renderHook } from '@testing-library/react-native';
import { act } from 'react';
import { AppState } from 'react-native';

jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

const mockSync = jest.fn(async () => {});
jest.mock('@/services/reminderScheduler', () => ({
  reminderScheduler: { sync: (...a: unknown[]) => mockSync(...(a as [])) },
}));

let mockZone = 'Africa/Johannesburg';
jest.mock('@/utils', () => ({
  ...jest.requireActual('@/utils'),
  localTimezone: () => mockZone,
}));

import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTodayStore } from '@/store/todayStore';

import { useReminderSync } from './useReminderSync';

let onAppState: ((state: string) => void) | null = null;

beforeEach(() => {
  jest.useFakeTimers();
  mockSync.mockClear();
  mockZone = 'Africa/Johannesburg';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    onAppState = handler as (state: string) => void;
    return { remove: jest.fn() } as never;
  });
  useAuthStore.setState({ status: 'authenticated' });
  useSettingsStore.setState({ hydrated: true });
});
afterEach(() => jest.useRealTimers());

it('reschedules reminders when the app comes back in a different timezone', () => {
  renderHook(() => useReminderSync());
  act(() => jest.advanceTimersByTime(1_500));
  expect(mockSync).toHaveBeenCalledTimes(1);

  // Landed in London; a one-off task reminder was scheduled for 09:00 Johannesburg.
  mockZone = 'Europe/London';
  act(() => onAppState?.('active'));
  act(() => jest.advanceTimersByTime(1_500));

  expect(mockSync).toHaveBeenCalledTimes(2);
});

it('does not reschedule on every return to the app', () => {
  renderHook(() => useReminderSync());
  act(() => jest.advanceTimersByTime(1_500));

  act(() => onAppState?.('active'));
  act(() => jest.advanceTimersByTime(1_500));

  expect(mockSync).toHaveBeenCalledTimes(1);
});

it('rebuilds once on a new day, so the week of reminders keeps rolling forward', () => {
  useTodayStore.setState({ date: '2026-10-14' });
  renderHook(() => useReminderSync());
  act(() => jest.advanceTimersByTime(1_500));
  expect(mockSync).toHaveBeenCalledTimes(1);

  // Opened the next morning, nothing else changed.
  act(() => useTodayStore.setState({ date: '2026-10-15' }));
  act(() => jest.advanceTimersByTime(1_500));
  expect(mockSync).toHaveBeenCalledTimes(2);
});
