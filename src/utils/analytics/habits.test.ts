import type { Habit, HabitSkipReason } from '@/types';

import { addDays } from '../date';
import { type Finding, waitingLabel } from './gate';
import {
  buildHabitFindings,
  buildHabitRollUp,
  buildHabitTimeFindings,
  skipReasonFinding,
} from './habits';

/**
 * The refusals matter more than the rate.
 *
 * Once an occurrence that came round unlogged counts as a miss — which is the
 * whole point of this roll-up — the denominator decides everything, and three
 * ways of getting it wrong all make a habit look worse than it is: counting days
 * before it existed, counting a day that has not finished, and counting seven
 * days a week for a habit planned three times a week.
 */

const TODAY = '2026-08-31'; // a Monday
const day = (offset: number) => addDays(TODAY, -offset);
/** A stored instant for a local wall-clock time, so its local day is the same in every zone. */
const at = (dateTime: string) => new Date(dateTime).toISOString();

function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    userId: 'u',
    name: 'Read',
    icon: 'book-outline',
    color: '#000',
    category: 'learning',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    archived: false,
    createdAt: at(`${day(90)}T08:00:00`),
    updatedAt: `${TODAY}T08:00:00.000Z`,
    ...over,
  } as Habit;
}

function only(h: Habit, days = 30) {
  return buildHabitFindings([h], days, TODAY)[0]!;
}

describe('a habit being broken', () => {
  it('has no adherence rate: an empty day is its good one, not a miss', () => {
    const quit = habit({ kind: 'quit', allowance: 0, slipLog: [{ date: day(2), at: null }] });
    expect(buildHabitFindings([quit], 30, TODAY)).toEqual([]);
    expect(buildHabitTimeFindings([quit], 30, TODAY)).toEqual([]);
  });
});

describe('an occurrence that came round unlogged is a miss', () => {
  it('counts every scheduled day in the denominator, logged or not', () => {
    const f = only(habit({ completedDates: [day(1), day(2), day(3)] }));
    expect(f.statement).toBe('Logged on 3 of 29 scheduled days (10%).');
  });

  it('names the silent misses, not only the recorded ones', () => {
    const f = only(
      habit({
        completedDates: Array.from({ length: 20 }, (_, i) => day(i + 1)),
        skips: [
          { date: day(22), keepStreak: true, createdAt: `${day(22)}T20:00:00.000Z` },
          { date: day(23), keepStreak: false, createdAt: `${day(23)}T20:00:00.000Z` },
        ],
      }),
    );
    // 29 decided days, 20 logged: nine missed, and seven of them silently.
    expect(f.detail).toContain(
      '9 missed: 7 with nothing recorded, 1 set aside as excused, 1 owned as missed.',
    );
  });

  it('says so plainly when nothing came round unlogged', () => {
    const f = only(habit({ completedDates: Array.from({ length: 29 }, (_, i) => day(i + 1)) }));
    expect(f.detail).toContain('Nothing came round unlogged in this window.');
    // Nothing was missed, so there is no gap to name.
    expect(f.detail).not.toContain('Longest gap');
  });
});

describe('how the days fell', () => {
  it('names the longest run kept and the longest gap', () => {
    const f = only(
      habit({
        completedDates: [
          ...Array.from({ length: 5 }, (_, i) => day(i + 1)),
          ...Array.from({ length: 3 }, (_, i) => day(i + 12)),
        ],
      }),
    );
    expect(f.detail).toContain('Longest run kept: 5 days');
    // The longest gap is the tail of the window, not the hole in the middle:
    // the habit was logged for a week and then not again.
    expect(f.detail).toContain('Longest gap: 15 days');
  });

  it('remarks on a run only when the rate alone does not explain it', () => {
    // Twenty days in a row out of twenty-nine. At this habit's own rate a
    // window this long would usually throw up about a week.
    const streak = only(
      habit({ completedDates: Array.from({ length: 20 }, (_, i) => day(i + 1)) }),
    );
    expect(streak.detail).toContain("longer than the 7 days this habit's own rate would usually");

    // The same rate, scattered: the longest run is what chance gives, and the
    // card says nothing extra about it.
    const scattered = only(
      habit({
        completedDates: Array.from({ length: 20 }, (_, i) => day(i + 1)).filter(
          (_, i) => i % 3 !== 2,
        ),
      }),
    );
    expect(scattered.detail).not.toContain('longer than');
  });

  it('says nothing about runs for a habit never logged', () => {
    expect(only(habit()).detail).not.toContain('Longest run');
  });
});

describe('a day still in progress is not a miss', () => {
  it('leaves an undecided today out of both halves of the rate', () => {
    const f = only(habit({ completedDates: [day(1)] }));
    expect(f.n).toBe(29);
  });

  it('counts today once it is logged', () => {
    const f = only(habit({ completedDates: [day(0)] }));
    expect(f.n).toBe(30);
    expect(f.statement).toBe('Logged on 1 of 30 scheduled days (3%).');
  });

  it('counts today once a skip is recorded against it', () => {
    const f = only(
      habit({ skips: [{ date: day(0), keepStreak: false, createdAt: `${day(0)}T09:00:00.000Z` }] }),
    );
    expect(f.n).toBe(30);
    expect(f.detail).toContain('1 owned as missed');
  });

  it('counts a part-logged multi-count day only once the day is over', () => {
    const multi = habit({ targetPerPeriod: 3, completedDates: [day(0)] });
    // One of three logged today — the day can still reach three.
    expect(buildHabitRollUp(multi, 30, TODAY).periods.some((p) => p.start === TODAY)).toBe(false);
  });
});

describe('a habit cannot have missed a day before it existed', () => {
  it('opens the window on its creation, not on the window start', () => {
    const young = habit({ createdAt: at(`${day(6)}T08:00:00`), completedDates: [day(5), day(4)] });
    const f = only(young);
    expect(f.n).toBe(6); // day(6) through day(1); today is undecided
    expect(f.ready).toBe(false);
  });

  it('says how much of the window predates it rather than only how long the wait is', () => {
    const young = habit({ createdAt: at(`${day(6)}T08:00:00`) });
    expect(only(young).gap).toBe(
      'The habit is 6 days old, so this window holds 6 scheduled days rather than a full 30 days.',
    );
  });

  it('keeps saying so in the detail once there is enough to state', () => {
    // Twelve days old in a thirty-day window: stated, and "of 12" still needs
    // its reason or it reads as eighteen missing days.
    const young = habit({
      createdAt: at(`${day(12)}T08:00:00`),
      completedDates: Array.from({ length: 10 }, (_, i) => day(i + 1)),
    });
    const f = only(young);
    expect(f.ready).toBe(true);
    expect(f.detail).toContain(
      'The habit is 12 days old, so this window holds 12 scheduled days rather than a full 30 days.',
    );
  });

  it('carries no gap once the window is older than the habit', () => {
    expect(only(habit()).gap).toBeNull();
  });
});

describe('a period is the habit own grain, not the calendar day', () => {
  it('counts a 3×-weekly habit in planned sessions, not in days of the week', () => {
    // Twelve whole weeks inside the window, three sessions logged in each.
    const dates: string[] = [];
    for (let week = 1; week <= 12; week += 1) {
      for (let i = 0; i < 3; i += 1) dates.push(addDays(TODAY, -(week * 7) + i));
    }
    const weekly = habit({ cadence: 'weekly', targetPerPeriod: 3, completedDates: dates });
    const f = only(weekly, 91);
    // Thirty-six planned, thirty-six logged. Counted per day this read as 36
    // of 84 — a habit that did everything it planned, reported at 43%.
    expect(f.statement).toBe('Logged 36 of 36 planned times (100%).');
  });

  it('waits on a 3×-weekly habit in weeks, not in sessions', () => {
    // Four weeks of three sessions is twelve sessions and four weeks of
    // behaviour. Counted by the session it cleared the gate in a month; the
    // three walks of one week are one week's decisions.
    const dates: string[] = [];
    for (let week = 1; week <= 4; week += 1) {
      for (let i = 0; i < 3; i += 1) dates.push(addDays(TODAY, -(week * 7) + i));
    }
    const f = only(habit({ cadence: 'weekly', targetPerPeriod: 3, completedDates: dates }));
    expect(f.ready).toBe(false);
    expect(f.n).toBe(4);
    expect(waitingLabel(f)).toBe('needs 6 more scheduled weeks');
  });

  it('counts a once-weekly habit in weeks', () => {
    const weekly = habit({
      cadence: 'weekly',
      targetPerPeriod: 1,
      completedDates: Array.from({ length: 9 }, (_, i) => day((i + 1) * 7)),
    });
    const f = only(weekly, 90);
    expect(f.unit).toBe('scheduled weeks');
    expect(f.statement).toBe('Logged in 9 of 12 scheduled weeks (75%).');
  });

  it('states nothing about a weekly habit inside a month, and waits in weeks', () => {
    // The gate is ten occurrences wherever the grain falls, and a month holds
    // four of them. Reported per day this was a 30-observation rate that looked
    // ten times better evidenced than it was; the honest version is a wait.
    const f = only(habit({ cadence: 'weekly', targetPerPeriod: 1 }), 30);
    expect(f.ready).toBe(false);
    expect(f.n).toBe(4);
    expect(waitingLabel(f)).toBe('needs 6 more scheduled weeks');
  });

  it('drops a week only part-way inside the window', () => {
    const weekly = habit({ cadence: 'weekly', targetPerPeriod: 1 });
    const periods = buildHabitRollUp(weekly, 30, TODAY).periods;
    // 30 days back from a Monday reaches mid-week; that half week is not a week.
    expect(periods).toHaveLength(4);
    for (const p of periods) expect(new Date(`${p.start}T00:00:00`).getDay()).toBe(1);
  });

  it('credits a multi-count day up to its target and no further', () => {
    const multi = habit({
      targetPerPeriod: 3,
      // Four ticked on one day, one on the next: four credited of six planned.
      completedDates: [day(2), day(2), day(2), day(2), day(1)],
    });
    const row = buildHabitRollUp(multi, 3, TODAY);
    expect(row.planned).toBe(6);
    expect(row.credited).toBe(4);
    expect(row.unrecorded).toBe(2);
  });
});

describe('which habits are shown', () => {
  it('leaves archived habits out', () => {
    expect(buildHabitFindings([habit({ archived: true })], 30, TODAY)).toEqual([]);
  });

  it('shows every habit, in the order given, however many there are', () => {
    // Seven daily, then one on Mondays only: the old five-busiest cut dropped
    // exactly this habit, the one scheduled least.
    const habits = [
      ...Array.from({ length: 7 }, (_, i) => habit({ id: `h${i}` })),
      habit({ id: 'mondays', cadence: 'specificDays', scheduleDays: [1] }),
    ];
    expect(buildHabitFindings(habits, 30, TODAY).map((f) => f.id)).toEqual(
      habits.map((h) => `habit-adherence-${h.id}`),
    );
  });

  it('leaves out a habit with nothing scheduled in the window', () => {
    const mondays = habit({ cadence: 'specificDays', scheduleDays: [1] });
    expect(buildHabitFindings([mondays], 3, TODAY)).toEqual([]);
  });

  it('counts a Monday habit in Mondays, not in days elapsed', () => {
    const mondays = habit({ cadence: 'specificDays', scheduleDays: [1] });
    const f = only(mondays);
    // Four decided Mondays in thirty days — today is the fifth and undecided.
    expect(f.n).toBe(4);
    expect(f.ready).toBe(false);
  });
});

describe('why habits were skipped', () => {
  const skip = (date: string, reason?: HabitSkipReason) => ({
    date,
    keepStreak: false,
    ...(reason && { reason }),
    createdAt: `${date}T20:00:00.000Z`,
  });

  it('counts the reasons given, across habits, most common first', () => {
    const f = skipReasonFinding(
      [
        habit({ skips: [skip(day(1), 'forgot'), skip(day(2), 'no_time')] }),
        habit({ id: 'h2', skips: [skip(day(3), 'forgot')] }),
      ],
      28,
      TODAY,
    );
    expect(f.statement).toBe('Of 3 skips recorded with a reason: 2 forgot, 1 no time.');
  });

  it('never counts a skip without a reason as "other"', () => {
    // A skip from before reasons existed was never asked for one.
    const f = skipReasonFinding(
      [habit({ skips: [skip(day(1), 'ill'), skip(day(2)), skip(day(3))] })],
      28,
      TODAY,
    );
    expect(f.statement).toBe('Of 1 skip recorded with a reason: 1 ill.');
    expect(f.detail).toContain('2 more gave no reason');
  });

  it('says that reasons describe recorded skips, not missed days', () => {
    const f = skipReasonFinding([habit({ skips: [skip(day(1), 'forgot')] })], 28, TODAY);
    expect(f.detail).toContain('missed days with nothing logged carry no reason');
  });

  it('names no single reason as the usual one', () => {
    const f = skipReasonFinding([habit({ skips: [skip(day(1), 'forgot')] })], 28, TODAY);
    expect(f.statement).not.toMatch(/usually|most often|mostly/);
  });

  it('waits, and says why, when skips carry no reasons yet', () => {
    const f = skipReasonFinding([habit({ skips: [skip(day(1))] })], 28, TODAY);
    expect(f.ready).toBe(false);
    expect(f.gap).toBe('1 skip was recorded in this window without a reason.');
  });
});

describe('the weekday a habit lapses on', () => {
  /** 91 days, logged every day except the given weekdays (0 = Sunday). */
  function missingOn(weekdays: number[], extraMisses: string[] = []) {
    const dates = Array.from({ length: 90 }, (_, i) => day(i + 1)).filter(
      (d) => !weekdays.includes(new Date(`${d}T00:00:00`).getDay()) && !extraMisses.includes(d),
    );
    return habit({ completedDates: dates, createdAt: at(`${day(100)}T08:00:00`) });
  }

  it('names a weekday that is missed far more than any other', () => {
    const f = only(missingOn([0]), 91);
    expect(f.detail).toMatch(
      /Missed most on Sundays \(1[23] of 1[23]\), clear of every other weekday\./,
    );
  });

  it('names nothing when the misses are spread across the week', () => {
    // One miss on each of a few different weekdays: no weekday stands apart.
    const scattered = [day(3), day(11), day(19), day(27), day(35)];
    expect(only(missingOn([], scattered), 91).detail).not.toContain('Missed most on');
  });

  it('says nothing inside a month, where no weekday has six occurrences', () => {
    expect(only(missingOn([0]), 28).detail).not.toContain('Missed most on');
  });

  it('names nothing for a habit never missed', () => {
    expect(only(missingOn([]), 91).detail).not.toContain('Missed most on');
  });
});

describe('when habits get done', () => {
  /** A local wall-clock instant on `date`, so the test reads the same in any zone. */
  const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00`).toISOString();

  /** Logged on `days` days back, at the given local times. */
  function timed(entries: [number, string][], extra: Partial<Habit> = {}) {
    return habit({
      completedDates: entries.map(([d]) => day(d)),
      completionLog: entries.map(([d, t]) => ({ date: day(d), at: at(day(d), t) })),
      ...extra,
    });
  }

  it('states the usual time once eight days are timed', () => {
    const times = ['07:00', '07:10', '07:20', '07:20', '07:30', '07:40', '07:50', '08:00'];
    const [f] = buildHabitTimeFindings([timed(times.map((t, i) => [i + 1, t]))], 28, TODAY);
    expect(f!.ready).toBe(true);
    expect(f!.figure).toBe('07:25');
    expect(f!.statement).toBe('Usually logged around 07:25.');
  });

  it('counts the first completion of a day, not every one', () => {
    // A multi-count habit ticked at 08:00 and 20:00 on the same day is one
    // day that started at 08:00.
    const h = habit({
      targetPerPeriod: 2,
      completedDates: [day(1), day(1)],
      completionLog: [
        { date: day(1), at: at(day(1), '20:00') },
        { date: day(1), at: at(day(1), '08:00') },
      ],
    });
    const [f] = buildHabitTimeFindings([h], 28, TODAY);
    expect(f!.n).toBe(1);
  });

  it('leaves ticks made on a later day out, and says how many', () => {
    // Timing began on day 3. Day 2 was completed after that with no time —
    // it was ticked on a later day.
    const h = habit({
      completedDates: [day(3), day(2), day(1)],
      completionLog: [
        { date: day(3), at: at(day(3), '07:00') },
        { date: day(1), at: at(day(1), '07:00') },
      ],
    });
    const [f] = buildHabitTimeFindings([h], 28, TODAY);
    expect(f!.n).toBe(2);
    expect(f!.gap).toBe('1 completion was ticked on a later day and carries no time.');
  });

  it('marks the reminder when one is set', () => {
    const times = Array.from({ length: 8 }, (_, i) => [i + 1, '07:30'] as [number, string]);
    const [f] = buildHabitTimeFindings(
      [timed(times, { reminderEnabled: true, reminderTime: '07:00' })],
      28,
      TODAY,
    );
    expect(f!.reminder).toBe(7 * 60);
    expect(f!.detail).toContain('Reminder set for 07:00.');
  });

  it('draws on a day-long clock axis', () => {
    const times = Array.from({ length: 8 }, (_, i) => [i + 1, '07:30'] as [number, string]);
    const [f] = buildHabitTimeFindings([timed(times)], 28, TODAY);
    expect(f!.estimate).toMatchObject({ unit: 'clock', min: 5 * 60, max: 23 * 60 });
  });

  it('ignores completions outside the window', () => {
    const [f] = buildHabitTimeFindings(
      [
        timed([
          [40, '07:00'],
          [1, '07:00'],
        ]),
      ],
      28,
      TODAY,
    );
    expect(f!.n).toBe(1);
  });

  it('has nothing to say about a habit never completed', () => {
    expect(buildHabitTimeFindings([habit()], 28, TODAY)).toEqual([]);
  });

  it('does not call a completion from before timing began back-dated', () => {
    // Timing began on day 3. Days 10 and 12 are older than the clock, not late.
    const h = habit({
      completedDates: [day(12), day(10), day(3)],
      completionLog: [{ date: day(3), at: at(day(3), '07:00') }],
    });
    const [f] = buildHabitTimeFindings([h], 28, TODAY);
    expect(f!.gap).not.toContain('later day');
  });

  it('says nothing at all before any completion has a time', () => {
    const h = habit({ completedDates: [day(1), day(2)] });
    expect(buildHabitTimeFindings([h], 28, TODAY)).toEqual([]);
  });
});

describe('a run is counted in the habit own periods', () => {
  it('counts a weekly habit kept every week as a run of weeks', () => {
    const weekly = habit({
      cadence: 'weekly',
      completedDates: Array.from({ length: 12 }, (_, i) => day((i + 1) * 7)),
    });
    // Counted in calendar days this was "1 day": Mondays are never neighbours.
    expect(only(weekly, 91).detail).toContain('Longest run kept: 12 weeks');
  });

  it('counts a Monday–Wednesday–Friday habit kept on each as one run', () => {
    const due: string[] = [];
    for (let i = 1; i <= 90; i += 1) {
      if ([1, 3, 5].includes(new Date(`${day(i)}T00:00:00`).getDay())) due.push(day(i));
    }
    const mwf = habit({ cadence: 'specificDays', scheduleDays: [1, 3, 5], completedDates: due });
    const f = only(mwf, 91);
    expect(f.detail).toContain(`Longest run kept: ${f.n} scheduled days`);
  });
});

describe('a habit counted several times a day', () => {
  /** Eight a day: `counts[i]` glasses on day i+1, over a habit 28 days old. */
  function water(counts: number[], over: Partial<Habit> = {}) {
    return habit({
      targetPerPeriod: 8,
      createdAt: at(`${day(counts.length)}T08:00:00`),
      completedDates: counts.flatMap((c, i) => Array<string>(c).fill(day(i + 1))),
      ...over,
    });
  }
  const width = (f: Finding) => f.estimate!.high - f.estimate!.low;

  it('waits in days, not in glasses', () => {
    // Sixteen glasses is two days. By the glass it cleared a gate of ten.
    const f = only(water([8, 8]));
    expect(f.ready).toBe(false);
    expect(f.n).toBe(2);
    expect(waitingLabel(f)).toBe('needs 8 more scheduled days');
  });

  it('says how the days split: all, some, none', () => {
    const counts = [8, 8, 8, 6, 6, 0, 0, 8, 8, 8, 8, 8, 3, 8];
    const f = only(water(counts));
    expect(f.statement).toBe('Logged 87 of 112 planned times (78%).');
    expect(f.detail).toContain('Of 14 days: all 8 on 9, some on 3, none on 2.');
  });

  it('names the unit when the habit has one, and weeks for a weekly habit', () => {
    const dates: string[] = [];
    for (let week = 1; week <= 12; week += 1) {
      const sessions = week % 3 === 0 ? 0 : week % 2 === 0 ? 2 : 3;
      for (let i = 0; i < sessions; i += 1) dates.push(addDays(TODAY, -(week * 7) + i));
    }
    const walks = habit({
      cadence: 'weekly',
      targetPerPeriod: 3,
      unit: 'walks',
      completedDates: dates,
    });
    expect(only(walks, 91).detail).toContain(
      'Of 12 weeks: all 3 walks in 4, some in 4, none in 4.',
    );
  });

  it('counts an all-or-nothing record as its days, not its glasses', () => {
    // Full and empty days alternating: 50% of glasses, and fourteen days of
    // behaviour. The same pattern on a once-a-day habit is the same evidence.
    const alternating = Array.from({ length: 28 }, (_, i) => (i % 2 === 0 ? 8 : 0));
    const once = habit({
      createdAt: at(`${day(28)}T08:00:00`),
      completedDates: alternating.flatMap((c, i) => (c > 0 ? [day(i + 1)] : [])),
    });
    expect(width(only(water(alternating)))).toBeCloseTo(width(only(once)), 2);
  });

  it('draws a steadier record narrower than an all-or-nothing one at the same rate', () => {
    const steady = only(water(Array(28).fill(4)));
    const lumpy = only(water(Array.from({ length: 28 }, (_, i) => (i % 2 === 0 ? 8 : 0))));
    expect(steady.figure).toBe(lumpy.figure);
    expect(width(steady)).toBeLessThan(width(lumpy));
  });

  it('calls only an empty stretch a gap, not days short of the target', () => {
    const counts = [8, 6, 6, 6, 6, 0, 0, 8, 8, 8, 8, 8, 8, 8];
    expect(only(water(counts)).detail).toContain('Longest gap: 2 days.');
  });

  it('names recorded skips among the short days, and only when there are some', () => {
    const counts = [8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 0, 0, 8, 8];
    expect(only(water(counts)).detail).not.toContain('short,');
    const skipped = water(counts, {
      skips: [{ date: day(11), keepStreak: true, createdAt: `${day(11)}T09:00:00.000Z` }],
    });
    expect(only(skipped).detail).toContain('Of the 2 days short, 1 set aside as excused.');
  });

  it('says how much of the window a young habit holds in days', () => {
    expect(only(water([8, 8, 8, 8, 8, 8])).gap).toBe(
      'The habit is 6 days old, so this window holds 6 scheduled days rather than a full 30 days.',
    );
  });
});
