jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { useAppDayStore } from './appDayStore';

/**
 * The merge rule is the point of this store.
 *
 * `first_open_at` / `last_open_at` merge by earliest/latest and `closed_at` by
 * earliest, which is what lets two devices write the same day in any order and
 * agree. The server does it in migration 0049; this does it locally, and the two
 * have to say the same thing or an offline device converges on a row it would
 * never have been sent.
 */

const DAY = '2026-09-15';

beforeEach(() => {
  useAppDayStore.setState({ days: {}, loaded: true });
});

describe('recording an open', () => {
  it('records the day the first time', () => {
    useAppDayStore.getState().recordOpen(DAY);
    const day = useAppDayStore.getState().days[DAY]!;
    expect(day.date).toBe(DAY);
    expect(day.firstOpenAt).toBeTruthy();
    expect(day.lastOpenAt).toBe(day.firstOpenAt);
  });

  it('keeps the earliest open and moves the latest', () => {
    useAppDayStore.setState({
      days: {
        [DAY]: {
          date: DAY,
          firstOpenAt: `${DAY}T07:00:00.000Z`,
          lastOpenAt: `${DAY}T07:00:00.000Z`,
        },
      },
      loaded: true,
    });
    useAppDayStore.getState().recordOpen(DAY);
    const day = useAppDayStore.getState().days[DAY]!;
    // Whatever the clock says now, it is later than 07:00 — the first open is
    // the observation and must not be overwritten by every later foreground.
    expect(day.firstOpenAt).toBe(`${DAY}T07:00:00.000Z`);
    expect(day.lastOpenAt).not.toBe(`${DAY}T07:00:00.000Z`);
  });

  it('leaves a recorded closing alone', () => {
    useAppDayStore.setState({
      days: { [DAY]: { date: DAY, closedAt: `${DAY}T08:00:00.000Z` } },
      loaded: true,
    });
    useAppDayStore.getState().recordOpen(DAY);
    const day = useAppDayStore.getState().days[DAY]!;
    expect(day.closedAt).toBe(`${DAY}T08:00:00.000Z`);
    expect(day.firstOpenAt).toBeTruthy();
  });
});

describe('closing a day', () => {
  it('records the closing without touching the open times', () => {
    useAppDayStore.setState({
      days: { [DAY]: { date: DAY, firstOpenAt: `${DAY}T07:00:00.000Z` } },
      loaded: true,
    });
    useAppDayStore.getState().closeDay(DAY);
    const day = useAppDayStore.getState().days[DAY]!;
    expect(day.closedAt).toBeTruthy();
    expect(day.firstOpenAt).toBe(`${DAY}T07:00:00.000Z`);
  });

  it('closes a day the app was never opened on', () => {
    // Closing is offered the morning after, so this is the ordinary case.
    useAppDayStore.getState().closeDay(DAY);
    expect(useAppDayStore.getState().days[DAY]!.closedAt).toBeTruthy();
    expect(useAppDayStore.getState().days[DAY]!.firstOpenAt).toBeUndefined();
  });

  it('keeps the earliest closing when it is closed twice', () => {
    useAppDayStore.setState({
      days: { [DAY]: { date: DAY, closedAt: `${DAY}T08:00:00.000Z` } },
      loaded: true,
    });
    useAppDayStore.getState().closeDay(DAY);
    expect(useAppDayStore.getState().days[DAY]!.closedAt).toBe(`${DAY}T08:00:00.000Z`);
  });

  it('reopens by dropping the closing, not the row', () => {
    useAppDayStore.setState({
      days: {
        [DAY]: { date: DAY, firstOpenAt: `${DAY}T07:00:00.000Z`, closedAt: `${DAY}T08:00:00.000Z` },
      },
      loaded: true,
    });
    useAppDayStore.getState().reopenDay(DAY);
    const day = useAppDayStore.getState().days[DAY]!;
    expect(day.closedAt).toBeUndefined();
    // The open time is an observation, and not the person's to retract.
    expect(day.firstOpenAt).toBe(`${DAY}T07:00:00.000Z`);
  });

  it('does nothing when there is no closing to undo', () => {
    useAppDayStore.getState().reopenDay(DAY);
    expect(useAppDayStore.getState().days[DAY]).toBeUndefined();
  });
});
