import type { DailyStateCheckIn, ISODateString, MoodCheckIn } from '@/types';

import { addDays, formatDate } from '../date';
import { buildCoverage, coverageFinding, type CoverageInput, windowCaption } from './coverage';
import { waitingLabel } from './gate';

/**
 * The finding that says whether the rest of the page can be read.
 *
 * Its two refusals are both about the edges of the window, and both of them
 * exist because the flattering version of this number is so easy to produce: a
 * month of logging against a month of pre-history reports a transformation, and
 * a day that is not over yet reports as silence.
 */

const TODAY = '2026-08-31';
const day = (offset: number) => addDays(TODAY, -offset);

function state(date: ISODateString): DailyStateCheckIn {
  return {
    id: `s-${date}`,
    userId: 'u',
    eventDate: date,
    slot: 'morning',
    recordedAt: `${date}T07:00:00.000Z`,
    mood: 6,
    energy: 5,
    stress: 3,
  } as unknown as DailyStateCheckIn;
}

function mood(date: ISODateString): MoodCheckIn {
  return {
    id: `m-${date}`,
    userId: 'u',
    date,
    timestamp: `${date}T12:00:00.000Z`,
    mood: 7,
    moodScale: 10,
  } as unknown as MoodCheckIn;
}

/** `dates` recorded as state entries, nothing else. */
function input(dates: ISODateString[]): CoverageInput {
  return { state: dates.map(state), moods: [] };
}

function findingFor(dates: ISODateString[], days = 30) {
  return coverageFinding(buildCoverage(input(dates), days, TODAY), days);
}

describe('a day before the record begins is not a day with nothing recorded', () => {
  it('states nothing when the record does not reach back a second window', () => {
    // Twelve days of logging, every one of them recorded. The window before
    // this one is not a month of silence — it is a month before the app.
    const dates = Array.from({ length: 12 }, (_, i) => day(i + 1));
    const f = findingFor(dates);
    expect(f.ready).toBe(false);
    expect(f.statement).toBeNull();
    expect(f.gap).toBe(
      `The 30 days before this window hold 0 days of the record, which begins on ${day(12)} — a day before the record began is not a day with nothing recorded.`,
    );
  });

  it('counts the current window from the first record, not from the window start', () => {
    const dates = Array.from({ length: 12 }, (_, i) => day(i + 1));
    const { current } = buildCoverage(input(dates), 30, TODAY);
    // Twelve days of record, eleven of them inside a window ending yesterday.
    expect(current.from).toBe(day(12));
    expect(current.days).toBe(12);
    expect(current.logged).toBe(12);
  });

  it('compares the two windows once the record spans both', () => {
    // The record opens on day 59, so both windows are full: 26 of the 29 days
    // behind today, and 14 of the 30 before those.
    const recent = Array.from({ length: 26 }, (_, i) => day(i + 1));
    const older = Array.from({ length: 14 }, (_, i) => day(i + 46));
    const f = findingFor([...recent, ...older]);
    expect(f.ready).toBe(true);
    // 29, not 30: today has nothing recorded and is not over.
    expect(f.statement).toBe(
      'Something was recorded on 26 of 29 days (90%), against 14 of 30 (47%) in the 30 days before.',
    );
  });

  it('waits in days on the thinner side', () => {
    // Nine days of record: the previous window holds none of it.
    const f = findingFor(Array.from({ length: 9 }, (_, i) => day(i + 1)));
    expect(f.n).toBe(0);
    expect(waitingLabel(f)).toBe('needs 10 more days on each side');
  });
});

describe('today is not a silent day until it is over', () => {
  it('leaves an unrecorded today out of the window', () => {
    const { current } = buildCoverage(input([day(1), day(2)]), 30, TODAY);
    expect(current.to).toBe(day(1));
  });

  it('counts today once something is recorded in it', () => {
    const { current } = buildCoverage(input([TODAY]), 30, TODAY);
    expect(current.to).toBe(TODAY);
    expect(current.logged).toBe(1);
  });
});

describe('what counts as a recorded day', () => {
  it('counts a mood check-in as well as a state entry', () => {
    const trend = buildCoverage({ state: [], moods: [mood(day(1))] }, 30, TODAY);
    expect(trend.current.logged).toBe(1);
  });

  it('counts a retired 1–5 check-in too — the person still showed up', () => {
    // The mood *series* excludes the old scale because it is a different
    // instrument. Coverage asks a different question.
    const old = { ...mood(day(1)), moodScale: 5 } as MoodCheckIn;
    expect(buildCoverage({ state: [], moods: [old] }, 30, TODAY).current.logged).toBe(1);
  });

  it('counts a day once however many times it was recorded', () => {
    const twice = { state: [state(day(1)), state(day(1))], moods: [mood(day(1))] };
    expect(buildCoverage(twice, 30, TODAY).current.logged).toBe(1);
  });

  it('describes the shape of the silence, not only its size', () => {
    // 60 days of history so the finding is ready: a run of four unrecorded days
    // inside the current window.
    const older = Array.from({ length: 30 }, (_, i) => day(i + 31));
    const recent = Array.from({ length: 29 }, (_, i) => day(i + 1)).filter(
      (d) => ![day(5), day(6), day(7), day(8)].includes(d),
    );
    const f = findingFor([...recent, ...older]);
    expect(f.detail).toBe('Longest stretch with nothing recorded: 4 days.');
  });

  it('says so when nothing is recorded at all', () => {
    const f = findingFor([]);
    expect(f.n).toBe(0);
    expect(f.gap).toBe('Nothing recorded yet, so there is no coverage to describe.');
  });
});

describe('a silent day is now up to three different days', () => {
  /** 60 days of record so the finding is ready, with four silent days in the
   *  current window. */
  function sixtyDays(silentDays: string[]) {
    const older = Array.from({ length: 30 }, (_, i) => day(i + 31));
    const recent = Array.from({ length: 29 }, (_, i) => day(i + 1)).filter(
      (d) => !silentDays.includes(d),
    );
    return [...recent, ...older];
  }

  const SILENT = [day(5), day(6), day(7), day(8)];

  it('names the days that were closed as having nothing to log', () => {
    const appDays = {
      [day(30)]: { date: day(30), firstOpenAt: `${day(30)}T08:00:00.000Z` },
      [day(5)]: { date: day(5), closedAt: `${day(4)}T08:00:00.000Z` },
      [day(6)]: { date: day(6), closedAt: `${day(5)}T08:00:00.000Z` },
    };
    const trend = buildCoverage({ ...input(sixtyDays(SILENT)), appDays }, 30, TODAY);
    const f = coverageFinding(trend, 30);
    expect(trend.current.closed).toBe(2);
    expect(f.detail).toContain('2 were closed as having nothing to log');
  });

  it('counts a day the app was not opened, from the day the open log begins', () => {
    const appDays = {
      // The open log starts at day 7, so days 8 and earlier are unknown rather
      // than unopened — the table did not exist to say otherwise.
      [day(7)]: { date: day(7), firstOpenAt: `${day(7)}T08:00:00.000Z` },
      [day(6)]: { date: day(6), firstOpenAt: `${day(6)}T08:00:00.000Z` },
    };
    const trend = buildCoverage({ ...input(sixtyDays(SILENT)), appDays }, 30, TODAY);
    // Four silent days; day 8 predates the log, 7 and 6 were opened, 5 was not.
    expect(trend.current.notOpened).toBe(1);
    expect(coverageFinding(trend, 30).detail).toContain('The app was not opened on 1 day of them');
  });

  it('says neither thing when the open log does not exist yet', () => {
    const f = coverageFinding(buildCoverage(input(sixtyDays(SILENT)), 30, TODAY), 30);
    expect(f.detail).toBe('Longest stretch with nothing recorded: 4 days.');
  });

  it('counts a day that was both unopened and closed in both, not as a partition', () => {
    // Closed the morning after, for a day the app was never opened: one day,
    // and both facts are true of it.
    const appDays = {
      [day(8)]: { date: day(8), firstOpenAt: `${day(8)}T08:00:00.000Z` },
      [day(5)]: { date: day(5), closedAt: `${day(4)}T08:00:00.000Z` },
    };
    const { current } = buildCoverage({ ...input(sixtyDays(SILENT)), appDays }, 30, TODAY);
    expect(current.closed).toBe(1);
    expect(current.notOpened).toBe(3); // days 7, 6 and 5 — day 8 was opened
  });
});

describe('what the window label holds', () => {
  const caption = (dates: ISODateString[], days = 28) =>
    windowCaption(buildCoverage(input(dates), days, TODAY), days, TODAY);
  const range = (days: number) => `${formatDate(day(days - 1))} – ${formatDate(TODAY)}`;

  it('names the dates and the days when the record fills the window', () => {
    const dates = Array.from({ length: 60 }, (_, i) => day(i));
    expect(caption(dates)).toBe(
      `${range(28)} · 28 days. Today is never a miss while it is still going.`,
    );
  });

  it('says where a record younger than the window starts, and how much of it is in view', () => {
    // Thirteen weeks chosen, eleven days of record — the case where every
    // count below reads as eighty missing days.
    const dates = Array.from({ length: 11 }, (_, i) => day(i + 1));
    expect(caption(dates, 91)).toBe(
      `${range(91)} · the record starts ${formatDate(day(11))}, so 11 days of it are in view. Today is never a miss while it is still going.`,
    );
  });

  it('does not count a silent today among the days in view', () => {
    const dates = Array.from({ length: 5 }, (_, i) => day(i + 1));
    expect(caption(dates)).toContain('so 5 days of it are in view');
    expect(caption([...dates, TODAY])).toContain('so 6 days of it are in view');
  });

  it('says nothing has been recorded rather than counting empty days', () => {
    expect(caption([])).toBe(`${range(28)} · nothing recorded yet.`);
  });
});
