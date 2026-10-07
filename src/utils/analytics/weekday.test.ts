import type { DailyStateCheckIn, MoodCheckIn } from '@/types';
import { addDays } from '@/utils';

import { buildComparison } from './compare';
import { buildWeekdayProfile, thinnestWeekdayLabel, weekdayOverlapNote } from './weekday';

const TODAY = '2026-08-31'; // a Monday

// String arithmetic, not `new Date(...).toISOString()`: parsing a bare date as
// local midnight and then formatting it as UTC shifts the day backwards in any
// timezone east of Greenwich, which silently moved every fixture by one day.
const day = (offset: number) => addDays(TODAY, -offset);

function state(date: string, mood: number, slot: 'morning' | 'evening' = 'morning') {
  return {
    id: `${date}-${slot}`,
    userId: 'u',
    eventDate: date,
    slot,
    recordedAt: `${date}T07:00:00.000Z`,
    source: 'manual',
    mood,
    energy: mood,
    stress: null,
    anxiety: null,
    connection: null,
    motivation: null,
    sleepQuality: null,
    restedness: null,
    loneliness: null,
    lifeSatisfaction: null,
    selfEfficacy: null,
    selfTrust: null,
    agency: null,
    meaning: null,
    createdAt: `${date}T07:00:00.000Z`,
    updatedAt: `${date}T07:00:00.000Z`,
  } as DailyStateCheckIn;
}

function checkIn(date: string, mood: number, scale: 5 | 10 = 10): MoodCheckIn {
  return {
    id: `${date}-c${mood}`,
    userId: 'u',
    timestamp: `${date}T13:00:00.000Z`,
    date,
    mood,
    moodScale: scale,
    emotions: [],
    energy: null,
    stress: null,
  };
}

/** `weeks` weeks of daily entries, `value` every day except Mondays. */
function weeks(count: number, value: number, mondayValue: number): DailyStateCheckIn[] {
  const out: DailyStateCheckIn[] = [];
  for (let i = 0; i < count * 7; i++) {
    const date = day(i);
    const isMonday = new Date(`${date}T00:00:00`).getDay() === 1;
    out.push(state(date, isMonday ? mondayValue : value));
  }
  return out;
}

describe('buildWeekdayProfile', () => {
  it('will not draw a profile from fewer than four observations per weekday', () => {
    const profile = buildWeekdayProfile({ state: weeks(3, 7, 4), moods: [] }, 'mood', 30, TODAY);
    expect(profile.drawable).toBe(false);
    expect(profile.nameable).toBe(false);
    expect(profile.highest).toBeNull();
  });

  it('draws at four per weekday but still names no winner', () => {
    const profile = buildWeekdayProfile({ state: weeks(4, 7, 4), moods: [] }, 'mood', 30, TODAY);
    expect(profile.drawable).toBe(true);
    expect(profile.nameable).toBe(false);
    expect(profile.lowest).toBeNull();
  });

  it('names the lowest weekday once every weekday has six and it stands apart', () => {
    const profile = buildWeekdayProfile({ state: weeks(6, 7, 4), moods: [] }, 'mood', 60, TODAY);
    expect(profile.nameable).toBe(true);
    expect(profile.lowest?.label).toBe('Mon');
    expect(profile.lowestDistinct).toBe(true);
  });

  it('names no highest weekday when six of them are tied', () => {
    // The fixture puts every non-Monday on exactly 7. There is a lowest day
    // here and there is no highest one: picking whichever of six identical
    // weekdays sorted last is the multiple-comparisons problem in miniature,
    // and it is what this profile used to do.
    const profile = buildWeekdayProfile({ state: weeks(6, 7, 4), moods: [] }, 'mood', 60, TODAY);
    expect(profile.highestDistinct).toBe(false);
    expect(profile.highest).toBeNull();
    expect(weekdayOverlapNote(profile)).toContain('highest');
  });

  it('names neither end when the weekdays are a noisy jumble', () => {
    // Same mean everywhere, different noise: six weeks of data, nothing to say.
    const noisy = weeks(6, 7, 7).map((entry, i) => ({
      ...entry,
      mood: 7 + ((i * 37) % 5) - 2,
    }));
    const profile = buildWeekdayProfile({ state: noisy, moods: [] }, 'mood', 60, TODAY);
    expect(profile.nameable).toBe(true);
    expect(profile.lowest).toBeNull();
    expect(profile.highest).toBeNull();
    expect(weekdayOverlapNote(profile)).toContain('not named');
  });

  it('says nothing about overlap while the gate is still the problem', () => {
    const profile = buildWeekdayProfile({ state: weeks(4, 7, 4), moods: [] }, 'mood', 30, TODAY);
    expect(weekdayOverlapNote(profile)).toBeNull();
  });

  it('gives a day one vote however many times it was recorded', () => {
    // Two entries on one day, one on another. A day you happened to check in
    // twice must not weigh double.
    const date = day(0);
    const profile = buildWeekdayProfile(
      { state: [state(date, 8), state(date, 4, 'evening')], moods: [] },
      'mood',
      7,
      TODAY,
    );
    const monday = profile.bars.find((b) => b.label === 'Mon')!;
    expect(monday.n).toBe(1);
    expect(monday.mean).toBe(6);
  });

  it('leaves legacy 1–5 check-ins out rather than rescaling them', () => {
    const profile = buildWeekdayProfile(
      { state: [], moods: [checkIn(day(0), 5, 5), checkIn(day(0), 8, 10)] },
      'mood',
      7,
      TODAY,
    );
    expect(profile.bars.find((b) => b.label === 'Mon')!.mean).toBe(8);
  });

  it('renders a weekday with no data as a gap, not a zero', () => {
    const profile = buildWeekdayProfile({ state: [state(day(0), 7)], moods: [] }, 'mood', 7, TODAY);
    expect(profile.bars.find((b) => b.label === 'Tue')!.mean).toBeNull();
  });
});

describe('buildComparison', () => {
  it('compares nothing when the previous window is too thin', () => {
    // A full current fortnight, three days of history behind it.
    const entries = [
      ...Array.from({ length: 14 }, (_, i) => state(day(i), 7)),
      ...Array.from({ length: 3 }, (_, i) => state(day(14 + i), 5)),
    ];
    const [mood] = buildComparison({ state: entries, moods: [] }, 14, TODAY, ['mood']);
    expect(mood!.ready).toBe(false);
    expect(mood!.delta).toBeNull();
    expect(mood!.shortfall).toBe(2);
  });

  it('reports the change once both windows carry enough days', () => {
    const entries = [
      ...Array.from({ length: 14 }, (_, i) => state(day(i), 7)),
      ...Array.from({ length: 14 }, (_, i) => state(day(14 + i), 5)),
    ];
    const [mood] = buildComparison({ state: entries, moods: [] }, 14, TODAY, ['mood']);
    expect(mood!.ready).toBe(true);
    expect(mood!.current).toBeCloseTo(7);
    expect(mood!.previous).toBeCloseTo(5);
    expect(mood!.delta).toBeCloseTo(2);
  });

  it('says when two windows cannot be told apart', () => {
    // Identical windows: the difference is zero and its interval spans it.
    const state = weeks(8, 7, 7).map((entry, i) => ({ ...entry, mood: 6 + (i % 3) }));
    const [row] = buildComparison({ state, moods: [] }, 28, TODAY, ['mood']);
    expect(row!.deltaInterval).not.toBeNull();
    expect(row!.deltaInterval!.low).toBeLessThan(0);
    expect(row!.deltaInterval!.high).toBeGreaterThan(0);
  });

  it('separates two windows only when they really differ', () => {
    // The last four weeks at 8, the four before at 4, both with a little
    // noise: a four-point gap clears any reasonable interval.
    const state = weeks(8, 7, 7).map((entry, i) => ({
      ...entry,
      mood: (i < 28 ? 8 : 4) + (i % 2 === 0 ? 0.5 : -0.5),
    }));
    const [row] = buildComparison({ state, moods: [] }, 28, TODAY, ['mood']);
    expect(row!.deltaInterval!.low).toBeGreaterThan(0);
  });

  it('does not let the two windows overlap', () => {
    // Only the current window has data; the previous one must stay empty
    // rather than borrowing the boundary day.
    const entries = Array.from({ length: 14 }, (_, i) => state(day(i), 7));
    const [mood] = buildComparison({ state: entries, moods: [] }, 14, TODAY, ['mood']);
    expect(mood!.currentN).toBe(14);
    expect(mood!.previousN).toBe(0);
  });
});

describe('thinnestWeekdayLabel', () => {
  const profile = (thinnest: { labels: string[]; n: number; shortfall: number }) =>
    ({ thinnest }) as unknown as Parameters<typeof thinnestWeekdayLabel>[0];

  it('names the one thinnest weekday', () => {
    expect(thinnestWeekdayLabel(profile({ labels: ['Tue'], n: 2, shortfall: 4 }))).toBe('Tue, 2');
  });

  it('names every weekday tied at the minimum, not just the first', () => {
    // "Tue" when Tuesday and Sunday are both on two is a true sentence that
    // leaves out half the reason the claim is still waiting.
    expect(thinnestWeekdayLabel(profile({ labels: ['Tue', 'Sun'], n: 2, shortfall: 4 }))).toBe(
      'Tue and Sun, 2 each',
    );
    expect(
      thinnestWeekdayLabel(profile({ labels: ['Mon', 'Tue', 'Sun'], n: 1, shortfall: 5 })),
    ).toBe('Mon, Tue and Sun, 1 each');
  });

  it('says so plainly when every weekday is equally thin', () => {
    // Listing all seven is a wall of text that says less than the sentence.
    expect(
      thinnestWeekdayLabel(
        profile({ labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], n: 0, shortfall: 6 }),
      ),
    ).toBe('0 on every weekday');
  });
});
