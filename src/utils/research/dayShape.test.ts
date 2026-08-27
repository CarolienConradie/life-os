import type { DailyStateCheckIn, MoodCheckIn } from '@/types';

import { buildDayShape, slotDeltas } from './dayShape';

const TODAY = '2026-08-26';

function state(patch: Partial<DailyStateCheckIn> = {}): DailyStateCheckIn {
  return {
    id: 's',
    userId: 'u',
    eventDate: TODAY,
    slot: 'morning',
    recordedAt: `${TODAY}T07:30:00.000Z`,
    source: 'manual',
    mood: null,
    energy: null,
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
    createdAt: TODAY,
    updatedAt: TODAY,
    ...patch,
  };
}

function mood(patch: Partial<MoodCheckIn> = {}): MoodCheckIn {
  return {
    id: 'm',
    userId: 'u',
    timestamp: `${TODAY}T13:00:00.000Z`,
    date: TODAY,
    mood: 3,
    moodScale: 10,
    emotions: [],
    energy: 6,
    stress: 4,
    ...patch,
  };
}

/** Local-time ISO so `hourOf` reads the hour we intend regardless of zone. */
const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00`).toISOString();

describe('scales are never forced together', () => {
  it('puts energy from all three sources on one shared axis', () => {
    // 1–10 on both surfaces, so one track is honest.
    const shape = buildDayShape(
      {
        state: [state({ energy: 5 }), state({ id: 'e', slot: 'evening', energy: 8 })],
        moods: [mood({ energy: 6, moodScale: 10 })],
      },
      'energy',
      7,
      TODAY,
    );
    expect(shape.sharedScale).toBe(true);
    expect(shape.tracks).toHaveLength(1);
    expect(shape.tracks[0]!.points).toHaveLength(3);
    expect(shape.tracks[0]!.scaleMax).toBe(10);
  });

  it('puts mood on one axis now that check-ins are asked on 1-10', () => {
    const shape = buildDayShape(
      { state: [state({ mood: 7 })], moods: [mood({ mood: 6, moodScale: 10 })] },
      'mood',
      7,
      TODAY,
    );
    expect(shape.sharedScale).toBe(true);
    expect(shape.tracks).toHaveLength(1);
    expect(shape.tracks[0]!.points).toHaveLength(2);
  });

  it('gives legacy 1-5 mood its own track rather than rescaling it', () => {
    // Multiplying the 1–5 scale by two would land values only on 2/4/6/8/10 and
    // inflate the variance — the defect that put quantised numbers into the old
    // wellness rows.
    const shape = buildDayShape(
      {
        state: [state({ mood: 7 })],
        moods: [
          mood({ id: 'new', mood: 6, moodScale: 10 }),
          mood({ id: 'old', mood: 3, moodScale: 5 }),
        ],
      },
      'mood',
      7,
      TODAY,
    );
    expect(shape.sharedScale).toBe(false);
    const legacy = shape.tracks.find((t) => t.key === 'legacy')!;
    expect(legacy.scaleMax).toBe(5);
    // Raw values preserved on both tracks.
    expect(legacy.points[0]!.value).toBe(3);
    expect(shape.tracks[0]!.points.map((p) => p.value).sort()).toEqual([6, 7]);
  });

  it('drops check-in energy from before the question was asked', () => {
    // Pre-0041 rows hold a hardcoded 5. Plotting them would draw a flat midday
    // line that reads as a real plateau.
    const shape = buildDayShape(
      { state: [state({ energy: 8 })], moods: [mood({ energy: 5, moodScale: 5 })] },
      'energy',
      7,
      TODAY,
    );
    expect(shape.tracks[0]!.points).toHaveLength(1);
    expect(shape.tracks[0]!.points[0]!.source).toBe('morning');
  });

  it('keeps check-in energy once it is genuinely asked', () => {
    const shape = buildDayShape(
      { state: [], moods: [mood({ energy: 7, moodScale: 10 })] },
      'energy',
      7,
      TODAY,
    );
    expect(shape.tracks[0]!.points).toHaveLength(1);
    expect(shape.tracks[0]!.points[0]!.value).toBe(7);
  });

  it('keeps stress on one axis too', () => {
    const shape = buildDayShape(
      { state: [state({ stress: 4 })], moods: [mood({ stress: 6, moodScale: 10 })] },
      'stress',
      7,
      TODAY,
    );
    expect(shape.sharedScale).toBe(true);
    expect(shape.tracks[0]!.points).toHaveLength(2);
  });
});

describe('placing points on the clock', () => {
  it('uses the real answer time for a same-day entry', () => {
    const shape = buildDayShape(
      { state: [state({ energy: 5, recordedAt: at(TODAY, '06:15') })], moods: [] },
      'energy',
      7,
      TODAY,
    );
    const p = shape.tracks[0]!.points[0]!;
    expect(p.hour).toBeCloseTo(6.25, 2);
    expect(p.approximateTime).toBe(false);
  });

  it('pins a catch-up entry to a nominal hour and flags it', () => {
    // A yesterday-evening entry answered this morning must not draw an
    // "evening" point at 09:00 — its recordedAt says nothing about when the day
    // actually felt that way.
    const shape = buildDayShape(
      {
        state: [
          state({
            eventDate: '2026-08-25',
            slot: 'evening',
            energy: 4,
            recordedAt: at(TODAY, '09:00'),
          }),
        ],
        moods: [],
      },
      'energy',
      7,
      TODAY,
    );
    const p = shape.tracks[0]!.points[0]!;
    expect(p.hour).toBe(21);
    expect(p.approximateTime).toBe(true);
  });

  it('reads a check-in time from its timestamp', () => {
    const shape = buildDayShape(
      { state: [], moods: [mood({ energy: 7, moodScale: 10, timestamp: at(TODAY, '14:30') })] },
      'energy',
      7,
      TODAY,
    );
    expect(shape.tracks[0]!.points[0]!.hour).toBeCloseTo(14.5, 2);
  });
});

describe('window and aggregation', () => {
  it('excludes days outside the window', () => {
    const shape = buildDayShape(
      {
        state: [state({ eventDate: '2026-07-01', energy: 5 }), state({ energy: 6 })],
        moods: [],
      },
      'energy',
      7,
      TODAY,
    );
    expect(shape.tracks[0]!.points).toHaveLength(1);
    expect(shape.days).toBe(1);
  });

  it('averages into hourly buckets', () => {
    const shape = buildDayShape(
      {
        state: [],
        moods: [
          mood({ id: 'a', energy: 4, moodScale: 10, timestamp: at(TODAY, '08:10') }),
          mood({ id: 'b', energy: 8, moodScale: 10, timestamp: at(TODAY, '08:50') }),
        ],
      },
      'energy',
      7,
      TODAY,
    );
    const buckets = shape.tracks[0]!.buckets;
    expect(buckets).toHaveLength(1);
    expect(buckets[0]!.mean).toBe(6);
    expect(buckets[0]!.n).toBe(2);
  });

  it('ignores unanswered measures rather than counting them as zero', () => {
    const shape = buildDayShape(
      { state: [state({ energy: null })], moods: [] },
      'energy',
      7,
      TODAY,
    );
    expect(shape.tracks[0]!.points).toHaveLength(0);
  });
});

describe('slotDeltas', () => {
  it('reports the morning to evening change', () => {
    const deltas = slotDeltas(
      [state({ energy: 4 }), state({ id: 'e', slot: 'evening', energy: 7 })],
      'energy',
      7,
      TODAY,
    );
    expect(deltas).toEqual([{ date: TODAY, morning: 4, evening: 7, delta: 3 }]);
  });

  it('skips a day missing either end rather than assuming no change', () => {
    // Treating a missing evening as "same as morning" would invent a delta of 0
    // on exactly the days most likely to be unusual.
    expect(slotDeltas([state({ energy: 4 })], 'energy', 7, TODAY)).toEqual([]);
  });
});
