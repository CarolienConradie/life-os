import { AppState, type AppStateStatus } from 'react-native';
import { create } from 'zustand';

import type { ISODateString, TimeOfDay } from '@/types';
import { getTimeOfDay, todayISO } from '@/utils';

/**
 * The app's single source of "now".
 *
 * LifeOS is a daily planner: essentially every derived value is keyed on
 * `todayISO()`. But nothing used to invalidate when the calendar day actually
 * rolled over — each "today" was computed at render or at store load and then
 * cached against a key with no time component. That one gap produced four
 * separate symptoms:
 *
 *   • yesterday's tasks kept showing as "due today"
 *   • a completed routine never reset for the new day
 *   • the evening reflection card never appeared at 6pm
 *   • streak and heatmap boundaries drifted
 *
 * It only bites when the app stays open across a boundary — which for a PWA tab
 * or a backgrounded phone app is the normal case, not an edge case.
 *
 * This store holds the current date and time-of-day and republishes them when
 * they change, so consumers re-render instead of silently going stale. Two
 * triggers, because neither alone is sufficient:
 *
 *   1. A timer aimed at the next boundary. Timers are throttled or suspended
 *      when a tab is backgrounded or a phone sleeps, so this can fire late.
 *   2. An AppState listener that re-checks whenever the app returns to the
 *      foreground — which is exactly when a suspended timer would have missed.
 */

interface TodayState {
  /** Current local calendar day (YYYY-MM-DD). */
  date: ISODateString;
  /** Current slot of the day — drives greetings and the evening ritual. */
  timeOfDay: TimeOfDay;
  /** Re-read the clock and publish if anything changed. Idempotent. */
  refresh: () => void;
}

export const useTodayStore = create<TodayState>((set, get) => ({
  date: todayISO(),
  timeOfDay: getTimeOfDay(),

  refresh() {
    const date = todayISO();
    const timeOfDay = getTimeOfDay();
    const prev = get();
    // Only `set` on a real change; a no-op set would re-render every consumer
    // on every tick.
    if (prev.date !== date || prev.timeOfDay !== timeOfDay) {
      set({ date, timeOfDay });
    }
  },
}));

/** Milliseconds until the next time-of-day boundary, or midnight — whichever
 *  comes first. Clamped so a bad clock can't schedule a zero-delay busy loop. */
export function msUntilNextBoundary(now: Date = new Date()): number {
  const next = new Date(now);
  next.setSeconds(0, 0);

  // `getTimeOfDay` switches at these hours; midnight (24) closes the day.
  const BOUNDARY_HOURS = [11, 14, 18, 21, 24];
  const hour = now.getHours();
  const nextHour = BOUNDARY_HOURS.find((h) => h > hour) ?? 24;
  next.setHours(nextHour, 0, 0, 0);

  return Math.max(1_000, next.getTime() - now.getTime());
}

let timer: ReturnType<typeof setTimeout> | null = null;
let subscription: { remove: () => void } | null = null;

function scheduleNext() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    useTodayStore.getState().refresh();
    scheduleNext();
  }, msUntilNextBoundary());
}

function onAppStateChange(status: AppStateStatus) {
  if (status !== 'active') return;
  // A backgrounded timer may have been suspended straight through a boundary.
  useTodayStore.getState().refresh();
  scheduleNext();
}

/**
 * Begin tracking day/time-of-day boundaries. Idempotent — safe to call from a
 * remounting root. Returns a teardown so tests (and hot reload) don't leak the
 * timer or the AppState subscription.
 */
export function startTodayTracking(): () => void {
  stopTodayTracking();
  useTodayStore.getState().refresh();
  scheduleNext();
  subscription = AppState.addEventListener('change', onAppStateChange);
  return stopTodayTracking;
}

export function stopTodayTracking() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (subscription) {
    subscription.remove();
    subscription = null;
  }
}

// ── Selectors ────────────────────────────────────────────────────────────────

/** Today's local ISO date, re-rendering the caller when the day rolls over. */
export const useToday = (): ISODateString => useTodayStore((s) => s.date);

/** Current time-of-day slot, re-rendering the caller when it changes. */
export const useTimeOfDay = (): TimeOfDay => useTodayStore((s) => s.timeOfDay);
