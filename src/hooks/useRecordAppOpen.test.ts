import { act, renderHook } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';

jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

import { useAppDayStore } from '@/store/appDayStore';
import { useAuthStore } from '@/store/authStore';

import { useRecordAppOpen } from './useRecordAppOpen';

/**
 * A day counts as used when someone was there, not because a tab was.
 *
 * The browser is stubbed: what matters is whether the page was in front, and
 * whether anyone touched it.
 */

const MONDAY = '2026-12-28';
const TUESDAY = '2026-12-29';

const originalOS = Platform.OS;
const originalState = Object.getOwnPropertyDescriptor(AppState, 'currentState');

let onAppState: ((state: string) => void) | null = null;
let inputs: Record<string, (() => void)[]> = {};

function setAppState(state: 'active' | 'background') {
  Object.defineProperty(AppState, 'currentState', { value: state, configurable: true });
}

/** Local time, so the day recorded is the day on the clock. */
function clock(day: string, time: string) {
  jest.setSystemTime(new Date(`${day}T${time}`));
}

const opened = (day: string) => useAppDayStore.getState().days[day]?.firstOpenAt;

function open(day: string) {
  return renderHook(({ today }: { today: string }) => useRecordAppOpen(today), {
    initialProps: { today: day },
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  onAppState = null;
  inputs = {};
  (globalThis as unknown as { document: unknown }).document = {
    addEventListener: (type: string, l: () => void) => (inputs[type] ??= []).push(l),
    removeEventListener: (type: string, l: () => void) => {
      inputs[type] = (inputs[type] ?? []).filter((x) => x !== l);
    },
  };
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    onAppState = handler as (state: string) => void;
    return { remove: jest.fn() } as never;
  });
  setAppState('active');
  useAuthStore.setState({ status: 'authenticated' });
  useAppDayStore.setState({ days: {}, loaded: true });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
  if (originalState) Object.defineProperty(AppState, 'currentState', originalState);
  delete (globalThis as unknown as { document?: unknown }).document;
});

it('counts the day the app is opened', () => {
  clock(MONDAY, '08:00:00');
  open(MONDAY);
  expect(opened(MONDAY)).toBe(new Date(`${MONDAY}T08:00:00`).toISOString());
});

it('does not count a new day for a tab left open behind others overnight', () => {
  clock(MONDAY, '20:00:00');
  const app = open(MONDAY);

  setAppState('background');
  act(() => onAppState?.('background'));
  clock(TUESDAY, '00:00:01');
  app.rerender({ today: TUESDAY });

  expect(opened(TUESDAY)).toBeUndefined();
});

it('counts the new day from when the tab is brought back, not from midnight', () => {
  clock(MONDAY, '20:00:00');
  const app = open(MONDAY);
  setAppState('background');
  clock(TUESDAY, '00:00:01');
  app.rerender({ today: TUESDAY });

  clock(TUESDAY, '09:30:00');
  setAppState('active');
  act(() => onAppState?.('active'));

  expect(opened(TUESDAY)).toBe(new Date(`${TUESDAY}T09:30:00`).toISOString());
});

it.each(['pointerdown', 'keydown', 'wheel'])(
  'counts a page left in front overnight from the first %s, not from midnight',
  (type) => {
    clock(MONDAY, '23:00:00');
    const app = open(MONDAY);
    clock(TUESDAY, '00:00:01');
    app.rerender({ today: TUESDAY });
    expect(opened(TUESDAY)).toBeUndefined();

    clock(TUESDAY, '07:15:00');
    act(() => inputs[type]?.forEach((l) => l()));
    expect(opened(TUESDAY)).toBe(new Date(`${TUESDAY}T07:15:00`).toISOString());
    // Once is enough: nothing is left listening to every key and click.
    expect(Object.values(inputs).flat()).toHaveLength(0);
  },
);

it('does not count a tab the browser opened in the background', () => {
  clock(TUESDAY, '03:00:00');
  setAppState('background');
  open(TUESDAY);
  expect(opened(TUESDAY)).toBeUndefined();
});

it('counts nothing while signed out', () => {
  clock(MONDAY, '08:00:00');
  useAuthStore.setState({ status: 'unauthenticated' });
  open(MONDAY);
  expect(opened(MONDAY)).toBeUndefined();
  expect(Object.values(inputs).flat()).toHaveLength(0);
});

it('counts a phone app in use at midnight, whose screen would have locked otherwise', () => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  clock(MONDAY, '23:50:00');
  const app = open(MONDAY);
  clock(TUESDAY, '00:00:01');
  app.rerender({ today: TUESDAY });
  expect(opened(TUESDAY)).toBe(new Date(`${TUESDAY}T00:00:01`).toISOString());
});
