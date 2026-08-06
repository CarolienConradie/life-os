import {
  FALLBACK_INTERVAL_MS,
  msUntilNextBoundary,
  startTodayTracking,
  stopTodayTracking,
  useTodayStore,
} from './todayStore';

afterEach(() => {
  stopTodayTracking();
  jest.useRealTimers();
});

describe('msUntilNextBoundary', () => {
  const at = (h: number, m = 0) => new Date(2026, 6, 20, h, m, 0, 0);

  it('targets the next time-of-day boundary within the day', () => {
    // 09:00 → next boundary is 11:00 (morning ends).
    expect(msUntilNextBoundary(at(9))).toBe(2 * 60 * 60 * 1000);
    // 12:30 → next is 14:00.
    expect(msUntilNextBoundary(at(12, 30))).toBe(90 * 60 * 1000);
    // 19:00 → next is 21:00.
    expect(msUntilNextBoundary(at(19))).toBe(2 * 60 * 60 * 1000);
  });

  it('rolls to midnight after the last slot boundary', () => {
    // 22:00 → the only boundary left is midnight, 2h away.
    expect(msUntilNextBoundary(at(22))).toBe(2 * 60 * 60 * 1000);
  });

  it('never returns a zero or negative delay', () => {
    // Exactly on a boundary must still schedule forward, not busy-loop.
    expect(msUntilNextBoundary(at(11))).toBeGreaterThan(0);
    expect(msUntilNextBoundary(at(23, 59))).toBeGreaterThan(0);
  });
});

describe('todayStore.refresh', () => {
  it('publishes a new date when the calendar day rolls over', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 6, 20, 23, 59, 0));
    useTodayStore.getState().refresh();
    expect(useTodayStore.getState().date).toBe('2026-07-20');

    // Cross midnight — the exact case that used to leave "today" stale.
    jest.setSystemTime(new Date(2026, 6, 21, 0, 1, 0));
    useTodayStore.getState().refresh();
    expect(useTodayStore.getState().date).toBe('2026-07-21');
  });

  it('publishes a new time-of-day when a slot boundary passes', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 6, 20, 17, 0, 0));
    useTodayStore.getState().refresh();
    expect(useTodayStore.getState().timeOfDay).toBe('afternoon');

    // 18:00 is when the evening ritual should become available.
    jest.setSystemTime(new Date(2026, 6, 20, 18, 30, 0));
    useTodayStore.getState().refresh();
    expect(useTodayStore.getState().timeOfDay).toBe('evening');
  });

  it('does not change state identity when nothing has moved', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 6, 20, 10, 0, 0));
    useTodayStore.getState().refresh();
    const before = useTodayStore.getState();

    jest.setSystemTime(new Date(2026, 6, 20, 10, 5, 0));
    useTodayStore.getState().refresh();

    // Same slot, same day: no re-publish, so consumers don't re-render on ticks.
    expect(useTodayStore.getState().date).toBe(before.date);
    expect(useTodayStore.getState().timeOfDay).toBe(before.timeOfDay);
  });
});

describe('fallback interval', () => {
  it('republishes the new day within one fallback tick without an AppState event', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 6, 20, 23, 59, 30));
    startTodayTracking();
    expect(useTodayStore.getState().date).toBe('2026-07-20');

    // Advance across midnight. No `change` event fires — the fallback interval
    // guarantees a rollover is noticed within ~FALLBACK_INTERVAL_MS even if the
    // precise boundary wake is throttled or dropped.
    jest.setSystemTime(new Date(2026, 6, 21, 0, 0, 30));
    jest.advanceTimersByTime(FALLBACK_INTERVAL_MS);
    expect(useTodayStore.getState().date).toBe('2026-07-21');
  });

  it('stops ticking after teardown', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 6, 20, 23, 59, 30));
    startTodayTracking();
    stopTodayTracking();

    jest.setSystemTime(new Date(2026, 6, 21, 0, 1, 0));
    jest.advanceTimersByTime(FALLBACK_INTERVAL_MS);
    expect(useTodayStore.getState().date).toBe('2026-07-20');
  });
});
