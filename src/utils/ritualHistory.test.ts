import { addDays } from './date';
import {
  buildRitualHistory,
  CATCH_UP_DAYS,
  catchUpDates,
  isCatchUpDate,
  type Ritual,
  ritualCoverage,
  ritualStreak,
} from './ritualHistory';

const TODAY = '2026-08-26';
// Local-day arithmetic, same as the code under test. `toISOString()` here would
// shift every date by a day in any non-UTC zone — the bug this whole module
// exists to keep out of the dataset.
const d = (n: number) => addDays(TODAY, -n);

function history(
  spec: {
    mornings?: string[];
    checkIns?: string[];
    reflections?: string[];
    skips?: Record<string, Ritual[]>;
  },
  days = 7,
) {
  return buildRitualHistory(
    {
      morningCheckIns: (spec.mornings ?? []).map((date) => ({ date })),
      checkIns: (spec.checkIns ?? []).map((date) => ({ date })),
      eveningCheckIns: (spec.reflections ?? []).map((date) => ({ date })),
      skips: spec.skips ?? {},
      today: TODAY,
    },
    days,
  );
}

describe('the quick check-in does not stay open', () => {
  // The morning and evening rituals describe a whole day, so they can be
  // answered late. The check-in asks how you feel right now — answering
  // Tuesday's on Thursday would be a fabricated observation, not a catch-up.
  it('closes a check-in with its day, while the rituals stay open', () => {
    const [today, yesterday] = history({});
    expect(today!.midday).toBe('open');
    expect(yesterday!.midday).toBe('missed');
    expect(yesterday!.morning).toBe('open');
    expect(yesterday!.evening).toBe('open');
  });

  it('still marks a day done when a check-in exists', () => {
    const h = history({ checkIns: [d(3)] });
    expect(h[3]!.midday).toBe('done');
  });
});

describe('catch-up window', () => {
  it('covers today plus CATCH_UP_DAYS back', () => {
    expect(catchUpDates(TODAY)).toEqual([d(0), d(1), d(2)]);
    expect(CATCH_UP_DAYS).toBe(2);
  });

  it('accepts today and the window, rejects older days', () => {
    expect(isCatchUpDate(d(0), TODAY)).toBe(true);
    expect(isCatchUpDate(d(2), TODAY)).toBe(true);
    expect(isCatchUpDate(d(3), TODAY)).toBe(false);
  });

  it('rejects a future date — you cannot pre-answer a day', () => {
    expect(isCatchUpDate('2026-08-27', TODAY)).toBe(false);
  });
});

describe('buildRitualHistory', () => {
  it('marks a day with an entry as done', () => {
    const h = history({ mornings: [d(1)] });
    expect(h.find((x) => x.date === d(1))!.morning).toBe('done');
  });

  it('keeps skipped distinct from missed', () => {
    // Both are "no entry", but only one records a decision — and the days a
    // reflection gets skipped are not a random sample of days.
    const h = history({ skips: { [d(4)]: ['evening'] } });
    expect(h.find((x) => x.date === d(4))!.evening).toBe('skipped');
    expect(h.find((x) => x.date === d(5))!.evening).toBe('missed');
  });

  it('marks days inside the catch-up window as open, not missed', () => {
    const h = history({});
    expect(h.find((x) => x.date === d(0))!.morning).toBe('open');
    expect(h.find((x) => x.date === d(2))!.morning).toBe('open');
    expect(h.find((x) => x.date === d(3))!.morning).toBe('missed');
  });

  it('lets a skip inside the window still read as skipped, not open', () => {
    const h = history({ skips: { [d(0)]: ['morning'] } });
    expect(h.find((x) => x.date === d(0))!.morning).toBe('skipped');
  });

  it('returns newest first', () => {
    expect(history({}).map((x) => x.date)).toEqual([d(0), d(1), d(2), d(3), d(4), d(5), d(6)]);
  });

  it('tracks the two rituals independently', () => {
    const h = history({ mornings: [d(3)], reflections: [] });
    const day = h.find((x) => x.date === d(3))!;
    expect(day.morning).toBe('done');
    expect(day.evening).toBe('missed');
  });
});

describe('ritualStreak', () => {
  it('counts consecutive completed days', () => {
    expect(ritualStreak(history({ mornings: [d(3), d(4), d(5)] }), 'morning')).toBe(3);
  });

  it('does not break on a still-open day — an unfinished today is not a zero', () => {
    // Today and the catch-up days are unsettled. If they counted as failures,
    // the number would read 0 every morning until the ritual was done, which is
    // pressure, not information.
    expect(ritualStreak(history({ mornings: [d(3), d(4)] }), 'morning')).toBe(2);
  });

  it('breaks on a missed day', () => {
    expect(ritualStreak(history({ mornings: [d(3), d(5)] }), 'morning')).toBe(1);
  });

  it('breaks on a skip — the streak describes data recorded, not effort', () => {
    expect(
      ritualStreak(history({ mornings: [d(3), d(5)], skips: { [d(4)]: ['morning'] } }), 'morning'),
    ).toBe(1);
  });

  it('is 0 when nothing settled is done', () => {
    expect(ritualStreak(history({}), 'morning')).toBe(0);
  });
});

describe('ritualCoverage', () => {
  it('is the share of settled days that were logged', () => {
    // 7-day window, 3 open (today + 2), 4 settled, 2 of them done.
    const h = history({ mornings: [d(3), d(4)] });
    expect(ritualCoverage(h, 'morning')).toBe(0.5);
  });

  it('excludes open days from the denominator', () => {
    const h = history({ mornings: [d(3), d(4), d(5), d(6)] });
    expect(ritualCoverage(h, 'morning')).toBe(1);
  });

  it('is null when nothing has settled yet', () => {
    expect(ritualCoverage(history({}, 2), 'morning')).toBeNull();
  });
});
