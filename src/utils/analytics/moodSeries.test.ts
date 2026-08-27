import type { DailyStateCheckIn, MoodCheckIn } from '@/types';

import { buildMoodSeries } from './moodSeries';

const TODAY = '2026-08-27';

function checkIn(date: string, mood: number, moodScale?: number): MoodCheckIn {
  return {
    id: `c-${date}-${mood}`,
    userId: 'u',
    date,
    timestamp: `${date}T13:00:00.000Z`,
    mood,
    moodScale,
    emotions: [],
    energy: null,
    stress: null,
  } as unknown as MoodCheckIn;
}

function state(date: string, slot: 'morning' | 'evening', mood: number | null): DailyStateCheckIn {
  return {
    id: `${slot}-${date}`,
    userId: 'u',
    eventDate: date,
    slot,
    mood,
    recordedAt: `${date}T07:00:00.000Z`,
    source: 'manual',
  } as DailyStateCheckIn;
}

const build = (input: Partial<Parameters<typeof buildMoodSeries>[0]>, opts = {}) =>
  buildMoodSeries({ checkIns: [], state: [], ...input }, { today: TODAY, ...opts });

describe('mood as a daily series', () => {
  it('pools morning, check-in and evening into one day', () => {
    const s = build({
      state: [state(TODAY, 'morning', 6), state(TODAY, 'evening', 8)],
      checkIns: [checkIn(TODAY, 7, 10)],
    });

    expect(s.values.at(-1)).toBe(7);
    expect(s.count).toBe(1); // one *day*, three answers
  });

  it('excludes the retired 1–5 scale entirely', () => {
    // Not converted, not drawn alongside — out. Doubling a 1–5 answer produces
    // values that can only land on even numbers, and the measurement starts
    // when the instrument settled.
    const s = build({ checkIns: [checkIn(TODAY, 4)] });

    expect(s.values.at(-1)).toBeNull();
    expect(s.avg).toBeNull();
    expect(s.count).toBe(0);
  });

  it('treats a check-in with no recorded scale as the old one, and drops it', () => {
    // Rows written before the change carry no scale. Defaulting them to 1–10
    // would silently rescale every historical answer downward.
    const s = build({ checkIns: [checkIn(TODAY, 3, undefined)] });
    expect(s.count).toBe(0);
  });

  it('starts at the first answer on the current scale, not at the first record', () => {
    // A window reaching back past the scale change must not open with a run of
    // empty days: nothing was missed there, the question was different.
    const s = build(
      { checkIns: [checkIn('2026-08-01', 4), checkIn('2026-08-26', 7, 10)] },
      { cutoff: '2026-07-28' },
    );

    expect(s.dates[0]).toBe('2026-08-26');
  });

  it('leaves days with no answer null rather than zero', () => {
    const s = build({ state: [state('2026-08-25', 'morning', 5)] }, { cutoff: '2026-08-25' });

    expect(s.values).toEqual([5, null, null]);
  });

  it('ignores a state row whose mood was not answered', () => {
    const s = build({ state: [state(TODAY, 'morning', null)] });
    expect(s.count).toBe(0);
  });

  it('spans the cutoff to today even where nothing was recorded', () => {
    const s = build(
      { checkIns: [checkIn('2026-08-24', 5, 10), checkIn(TODAY, 8, 10)] },
      { cutoff: '2026-08-24' },
    );

    expect(s.dates).toEqual(['2026-08-24', '2026-08-25', '2026-08-26', '2026-08-27']);
    expect(s.labels[0]).toBe('08/24');
    expect(s.labels.at(-1)).toBe('08/27');
  });

  it('starts at the earliest recorded day when there is no cutoff', () => {
    const s = build({ checkIns: [checkIn('2026-08-25', 6, 10)] });
    expect(s.dates[0]).toBe('2026-08-25');
  });

  it('leaves days inside the series with no answer null rather than dropping them', () => {
    const s = build(
      { checkIns: [checkIn('2026-08-25', 6, 10), checkIn(TODAY, 8, 10)] },
      { cutoff: '2026-08-25' },
    );
    expect(s.values).toEqual([6, null, 8]);
  });

  it('caps a very long history rather than drawing a year of empty days', () => {
    const s = build({ checkIns: [checkIn('2020-01-01', 6, 10)] }, { maxDays: 10 });
    expect(s.dates).toHaveLength(11);
  });

  it('averages days, not answers', () => {
    // Two answers on one day and one on another must weight the days equally —
    // otherwise a day you happened to check in on three times pulls the mean.
    const s = build(
      {
        checkIns: [
          checkIn('2026-08-26', 2, 10),
          checkIn('2026-08-26', 4, 10),
          checkIn(TODAY, 9, 10),
        ],
      },
      { cutoff: '2026-08-26' },
    );

    expect(s.values).toEqual([3, 9]);
    expect(s.avg).toBe(6);
  });
});
