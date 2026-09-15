import type { DailyStateCheckIn, Habit, MoodCheckIn, Task } from '@/types';

import { buildFindings, type FindingsInput } from './findings';

const TODAY = '2026-08-31';

function iso(date: string, hour: number, minute = 0): string {
  return new Date(
    `${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`,
  ).toISOString();
}

function day(offset: number): string {
  const d = new Date(`${TODAY}T00:00:00`);
  d.setDate(d.getDate() - offset);
  return d.toISOString().slice(0, 10);
}

function state(
  date: string,
  slot: 'morning' | 'evening',
  values: Partial<Record<'mood' | 'energy', number>>,
  hour = slot === 'morning' ? 7 : 21,
): DailyStateCheckIn {
  return {
    id: `${date}-${slot}`,
    userId: 'u',
    eventDate: date,
    slot,
    recordedAt: iso(date, hour),
    source: 'manual',
    mood: values.mood ?? null,
    energy: values.energy ?? null,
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
    createdAt: iso(date, hour),
    updatedAt: iso(date, hour),
  };
}

function checkIn(date: string, hour: number, energy: number): MoodCheckIn {
  return {
    id: `${date}-${hour}`,
    userId: 'u',
    timestamp: iso(date, hour),
    date,
    mood: 7,
    moodScale: 10,
    emotions: [],
    energy,
    stress: null,
  };
}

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
    createdAt: iso(day(90), 8),
    updatedAt: iso(TODAY, 8),
    ...over,
  } as Habit;
}

function task(dueDate: string, completedOn: string): Task {
  return {
    id: `${dueDate}-${completedOn}`,
    userId: 'u',
    title: 'A task',
    category: 'work',
    priority: 'medium',
    recurrence: 'none',
    dueDate,
    completed: true,
    completedAt: iso(completedOn, 16),
    createdAt: iso(dueDate, 8),
    updatedAt: iso(completedOn, 16),
  };
}

const EMPTY: FindingsInput = { state: [], moods: [], habits: [], tasks: [] };

function byId(input: FindingsInput, id: string, days = 30) {
  // The time-of-day findings follow the screen's selected measure; these
  // fixtures are written in mood and energy, which is the default pairing.
  const measure = id === 'slot-drift' ? 'mood' : 'energy';
  return buildFindings(input, days, TODAY, measure).find((f) => f.id === id)!;
}

describe('buildFindings', () => {
  it('states nothing on an empty dataset, and says so per finding', () => {
    const findings = buildFindings(EMPTY, 30, TODAY);
    expect(findings.length).toBeGreaterThan(0);
    for (const f of findings) {
      expect(f.ready).toBe(false);
      expect(f.statement).toBeNull();
      expect(f.detail).toBeNull();
    }
  });

  it('never states a mood drift below the paired-days gate', () => {
    const entries: DailyStateCheckIn[] = [];
    for (let i = 0; i < 11; i++) {
      entries.push(state(day(i), 'morning', { mood: 5 }));
      entries.push(state(day(i), 'evening', { mood: 7 }));
    }
    const f = byId({ ...EMPTY, state: entries }, 'slot-drift');
    expect(f.n).toBe(11);
    expect(f.ready).toBe(false);
    expect(f.statement).toBeNull();
  });

  it('counts only days where both ends were recorded', () => {
    const entries: DailyStateCheckIn[] = [];
    for (let i = 0; i < 14; i++) {
      entries.push(state(day(i), 'morning', { mood: 5 }));
      // Four days never got an evening answer; they are not "no change".
      if (i >= 4) entries.push(state(day(i), 'evening', { mood: 7 }));
    }
    const f = byId({ ...EMPTY, state: entries }, 'slot-drift');
    expect(f.n).toBe(10);
    expect(f.ready).toBe(false);
  });

  it('states the drift once enough days carry both ends', () => {
    const entries: DailyStateCheckIn[] = [];
    for (let i = 0; i < 14; i++) {
      entries.push(state(day(i), 'morning', { mood: 5 }));
      entries.push(state(day(i), 'evening', { mood: i < 12 ? 7 : 4 }));
    }
    const f = byId({ ...EMPTY, state: entries }, 'slot-drift');
    expect(f.ready).toBe(true);
    expect(f.statement).toBe(
      'Mood was higher in the evening on 12 of 14 days with both ends recorded.',
    );
  });

  it('states the drift in whichever direction actually dominates', () => {
    // A measure that mostly falls by evening — stress, on most evenings. Always
    // saying "higher" would report it as "higher on 0 of 14 days".
    const entries: DailyStateCheckIn[] = [];
    for (let i = 0; i < 14; i++) {
      entries.push(state(day(i), 'morning', { mood: 7 }));
      entries.push(state(day(i), 'evening', { mood: 4 }));
    }
    const f = byId({ ...EMPTY, state: entries }, 'slot-drift');
    expect(f.statement).toBe(
      'Mood was lower in the evening on 14 of 14 days with both ends recorded.',
    );
    expect(f.detail).toContain('Higher on 0');
  });

  it('will not name a low-energy window until one window is dense enough', () => {
    // 24 readings, but spread one per day across different hours: plenty
    // overall, nothing to say about any particular part of the day.
    const moods = Array.from({ length: 24 }, (_, i) => checkIn(day(i), 6 + (i % 12), 5));
    const f = byId({ ...EMPTY, moods }, 'low-point');
    expect(f.ready).toBe(false);
    expect(f.statement).toBeNull();
  });

  it('will not call a window the lowest when it is the only one with enough readings', () => {
    // 24 readings, all between 14:00 and 16:00: both gates pass, but "lowest"
    // needs something to be lower than — the detail used to compare the window
    // with itself ("Mean 3.0 there, against 3.0 between 14:00 and 16:00").
    const moods = Array.from({ length: 24 }, (_, i) => checkIn(day(i), 15, 3));
    const f = byId({ ...EMPTY, moods }, 'low-point');
    expect(f).toMatchObject({ ready: false, statement: null, detail: null });
    expect(f.unit).toBe('readings in a second two-hour window');
  });

  it('names the lowest window once both thresholds clear', () => {
    const moods: MoodCheckIn[] = [];
    for (let i = 0; i < 12; i++) {
      moods.push(checkIn(day(i), 9, 8));
      moods.push(checkIn(day(i), 15, 3));
    }
    const f = byId({ ...EMPTY, moods }, 'low-point');
    expect(f.ready).toBe(true);
    expect(f.statement).toBe('Energy usually sits lowest between 14:00 and 16:00.');
    expect(f.n).toBe(24);
  });

  it('counts habit adherence in scheduled occurrences, not days elapsed', () => {
    const mondays = habit({
      cadence: 'specificDays',
      scheduleDays: [1],
      completedDates: [],
    });
    const f = byId({ ...EMPTY, habits: [mondays] }, `habit-adherence-${mondays.id}`);
    // Four or five Mondays in a 30-day window — far short of the gate, even
    // though thirty days have passed.
    expect(f.n).toBeLessThanOrEqual(5);
    expect(f.ready).toBe(false);
  });

  it('reports the habit rate over its scheduled days', () => {
    const daily = habit({
      completedDates: Array.from({ length: 9 }, (_, i) => day(i)),
    });
    const f = byId({ ...EMPTY, habits: [daily] }, `habit-adherence-${daily.id}`);
    expect(f.ready).toBe(true);
    expect(f.n).toBe(30);
    expect(f.statement).toBe('Logged on 9 of 30 scheduled days (30%).');
  });

  it('reads excused and owned skips back separately', () => {
    const daily = habit({
      completedDates: Array.from({ length: 20 }, (_, i) => day(i)),
      skips: [
        { date: day(21), keepStreak: true, createdAt: iso(day(21), 20) },
        { date: day(22), keepStreak: false, createdAt: iso(day(22), 20) },
      ],
    });
    const f = byId({ ...EMPTY, habits: [daily] }, `habit-adherence-${daily.id}`);
    expect(f.detail).toBe('1 day set aside as excused, 1 owned as missed.');
  });

  it('will not state a task latency below 15 completed dated tasks', () => {
    const tasks = Array.from({ length: 14 }, (_, i) => task(day(i + 1), day(i)));
    const f = byId({ ...EMPTY, tasks }, 'task-latency');
    expect(f.n).toBe(14);
    expect(f.ready).toBe(false);
  });

  it('states a median latency, not a mean dragged by one straggler', () => {
    // Fifteen tasks: fourteen done the day after, one three weeks late.
    const tasks = [
      ...Array.from({ length: 14 }, (_, i) => task(day(i + 1), day(i))),
      task(day(29), day(8)),
    ];
    const f = byId({ ...EMPTY, tasks }, 'task-latency');
    expect(f.ready).toBe(true);
    expect(f.statement).toBe('Tasks were typically completed 1 day after their due date.');
  });

  it('ignores undated tasks — an undated task cannot be late', () => {
    const tasks: Task[] = [
      ...Array.from({ length: 20 }, (_, i) => ({
        ...task(day(i + 1), day(i)),
        dueDate: undefined,
      })),
    ];
    const f = byId({ ...EMPTY, tasks }, 'task-latency');
    expect(f.n).toBe(0);
    expect(f.ready).toBe(false);
  });
});
