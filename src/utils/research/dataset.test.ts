import type {
  DailyStateCheckIn,
  Habit,
  MoodCheckIn,
  MorningEntry,
  Reflection,
  Routine,
  Task,
} from '@/types';

import { addDays } from '../date';
import {
  buildResearchDataset,
  DATASET_COLUMNS,
  type ResearchDatasetInput,
  toResearchCSV,
} from './dataset';

const TODAY = '2026-08-26';
const d = (n: number) => addDays(TODAY, -n);
/** An instant at a local wall-clock time, so a fixture means the same day in any zone. */
const localAt = (date: string, hour: number) =>
  new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`).toISOString();

function state(patch: Partial<DailyStateCheckIn> = {}): DailyStateCheckIn {
  return {
    id: 's',
    userId: 'u',
    eventDate: TODAY,
    slot: 'morning',
    recordedAt: `${TODAY}T07:00:00.000Z`,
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
    createdAt: `${TODAY}T07:00:00.000Z`,
    updatedAt: `${TODAY}T07:00:00.000Z`,
    ...patch,
  };
}

function habit(patch: Partial<Habit> = {}): Habit {
  return {
    id: 'h',
    userId: 'u',
    name: 'Habit',
    icon: 'x',
    color: '#000',
    category: 'health',
    cadence: 'daily',
    targetPerPeriod: 1,
    completedDates: [],
    reminderEnabled: false,
    archived: false,
    createdAt: TODAY,
    updatedAt: TODAY,
    ...patch,
  };
}

function mkRoutine(patch: Partial<Routine> = {}): Routine {
  return {
    id: 'r',
    userId: 'u',
    name: 'Morning',
    type: 'morning',
    days: [],
    steps: [{ id: 's1', title: 'One' }],
    completedStepIds: [],
    completedDates: [],
    active: true,
    createdAt: TODAY,
    updatedAt: TODAY,
    ...patch,
  };
}

function empty(): ResearchDatasetInput {
  return {
    state: [],
    mornings: [],
    reflections: [],
    moods: [],
    habits: [],
    routines: [],
    tasks: [],
    context: [],
    ritualSkips: {},
  };
}

function build(patch: Partial<ResearchDatasetInput>, days = 3) {
  return buildResearchDataset({ ...empty(), ...patch }, days, TODAY);
}

describe('subject tagging', () => {
  it('tags every row with the subject, so two exports can be pooled', () => {
    // Two participants. A row is only interpretable next to whose day it is,
    // and concatenating two files must not lose that.
    const rows = buildResearchDataset({ ...empty(), subjectId: 'user-a' }, 2, TODAY);
    expect(rows.every((r) => r.subject_id === 'user-a')).toBe(true);
  });

  it('is null when no subject is supplied rather than inventing one', () => {
    expect(build({})[0]!.subject_id).toBeNull();
  });

  it('puts subject_id first in the CSV so pooled files line up', () => {
    expect(DATASET_COLUMNS[0]).toBe('subject_id');
  });
});

describe('shape', () => {
  it('returns one row per day, oldest first', () => {
    // A time series wants oldest-first; every UI surface sorts newest-first and
    // the two must not be confused.
    expect(build({}, 3).map((r) => r.date)).toEqual([d(2), d(1), d(0)]);
  });

  it('emits every declared column on every row', () => {
    const row = build({})[0]!;
    for (const c of DATASET_COLUMNS) expect(row).toHaveProperty(c);
  });
});

describe('nothing is imputed', () => {
  it('leaves unrecorded state as null, not zero', () => {
    const row = build({})[0]!;
    expect(row.morning_mood).toBeNull();
    expect(row.evening_meaning).toBeNull();
  });

  it('reports a null habit rate when nothing was scheduled, not 0%', () => {
    // "No habits due" is not "0% of habits done". A zero here would drag every
    // average down with days that had nothing to do.
    const row = build({})[0]!;
    expect(row.habits_scheduled).toBe(0);
    expect(row.habit_completion_rate).toBeNull();
  });

  it('counts no habit or routine on a day before it existed', () => {
    // A habit created today contributed a scheduled miss to every earlier row,
    // which is a manufactured miss in the file the notebook reads. The app's
    // roll-up has always refused this; the export did not.
    const rows = build({
      habits: [habit({ createdAt: localAt(TODAY, 7) })],
      routines: [mkRoutine({ createdAt: localAt(TODAY, 7) })],
    });
    expect(rows.map((r) => r.habits_scheduled)).toEqual([0, 0, 1]);
    expect(rows.map((r) => r.routines_scheduled)).toEqual([0, 0, 1]);
    expect(rows[0]!.habit_completion_rate).toBeNull();
  });

  it('leaves the app-open column null before the open log begins', () => {
    // No row for a day means nothing was watching it, which is not the same as
    // the app having been closed all of it. A `false` here would announce an
    // absence the dataset cannot observe.
    const rows = build({ appDays: { [TODAY]: { date: TODAY, firstOpenAt: localAt(TODAY, 7) } } });
    expect(rows.map((r) => r.app_opened)).toEqual([null, null, true]);
    expect(rows[0]!.first_open_at).toBeNull();
  });

  it('separates a day the app was shut from a day it was open and silent', () => {
    const rows = build({
      appDays: {
        [d(2)]: { date: d(2), firstOpenAt: localAt(d(2), 7) },
        [d(1)]: { date: d(1) },
        [TODAY]: { date: TODAY, firstOpenAt: localAt(TODAY, 8), closedAt: localAt(TODAY, 9) },
      },
    });
    expect(rows.map((r) => r.app_opened)).toEqual([true, false, true]);
    expect(rows.map((r) => r.day_closed)).toEqual([false, false, true]);
  });

  it('reports a null task rate when nothing was due', () => {
    expect(build({})[0]!.task_completion_rate).toBeNull();
  });

  it('computes a rate when there is something to rate', () => {
    const rows = build({ habits: [habit({ completedDates: [d(0)] }), habit({ id: 'h2' })] });
    const today = rows[rows.length - 1]!;
    expect(today.habits_scheduled).toBe(2);
    expect(today.habits_completed).toBe(1);
    expect(today.habit_completion_rate).toBe(0.5);
  });
});

describe('state slots', () => {
  it('pivots morning and evening onto one row without merging them', () => {
    const rows = build({
      state: [
        state({ slot: 'morning', mood: 7, sleepQuality: 4 }),
        state({ id: 'e', slot: 'evening', mood: 3, meaning: 9 }),
      ],
    });
    const today = rows[rows.length - 1]!;
    expect(today.morning_mood).toBe(7);
    expect(today.morning_sleep_quality).toBe(4);
    expect(today.evening_mood).toBe(3);
    expect(today.evening_meaning).toBe(9);
  });

  it('records per-slot coverage so a sparse slot is visible', () => {
    const rows = build({ state: [state({ mood: 7, energy: 6 })] });
    const today = rows[rows.length - 1]!;
    expect(today.morning_state_coverage).toBe(2);
    expect(today.evening_state_coverage).toBe(0);
  });

  it('carries recordedAt and source through as provenance', () => {
    const rows = build({
      state: [state({ recordedAt: `${TODAY}T09:00:00.000Z`, source: 'migrated_local' })],
    });
    const today = rows[rows.length - 1]!;
    expect(today.morning_state_recorded_at).toBe(`${TODAY}T09:00:00.000Z`);
    expect(today.morning_state_source).toBe('migrated_local');
  });
});

describe('mood check-ins are summarised, not merged into the slots', () => {
  it('summarises the day without touching morning_mood', () => {
    const moods: MoodCheckIn[] = [
      {
        id: 'm1',
        userId: 'u',
        timestamp: `${TODAY}T08:00:00.000Z`,
        date: TODAY,
        mood: 2,
        moodScale: 5,
        emotions: [],
        energy: 5,
        stress: 5,
      },
      {
        id: 'm2',
        userId: 'u',
        timestamp: `${TODAY}T20:00:00.000Z`,
        date: TODAY,
        mood: 4,
        moodScale: 5,
        emotions: [],
        energy: 5,
        stress: 5,
      },
    ];
    const rows = build({ moods });
    const today = rows[rows.length - 1]!;

    expect(today.mood_checkin_count).toBe(2);
    expect(today.mood_scale).toBe(5);
    expect(today.mood_mean).toBe(3);
    expect(today.mood_min).toBe(2);
    expect(today.mood_max).toBe(4);
    expect(today.mood_first_at).toBe(`${TODAY}T08:00:00.000Z`);
    // The 1–5 momentary scale must never leak into the 1–10 slot columns.
    expect(today.morning_mood).toBeNull();
  });
});

describe('check-in scale and midday energy', () => {
  const checkin = (patch: Partial<MoodCheckIn>): MoodCheckIn => ({
    id: `c${Math.random()}`,
    userId: 'u',
    timestamp: `${TODAY}T13:00:00.000Z`,
    date: TODAY,
    mood: 6,
    moodScale: 10,
    emotions: [],
    energy: 4,
    stress: 7,
    ...patch,
  });

  it('reports the scale the mood figures are on', () => {
    const today = build({ moods: [checkin({})] }).slice(-1)[0]!;
    expect(today.mood_scale).toBe(10);
    expect(today.mood_mean).toBe(6);
  });

  it('summarises only the current scale on a day that mixes both', () => {
    // Averaging a 1–5 and a 1–10 answer yields a number on neither scale.
    const today = build({
      moods: [checkin({ mood: 8 }), checkin({ id: 'old', mood: 3, moodScale: 5 })],
    }).slice(-1)[0]!;
    expect(today.mood_scale).toBe(10);
    expect(today.mood_mean).toBe(8);
    // The event count still counts every check-in that happened.
    expect(today.mood_checkin_count).toBe(2);
  });

  it('still reports a legacy-only day, labelled with its own scale', () => {
    const today = build({ moods: [checkin({ mood: 4, moodScale: 5 })] }).slice(-1)[0]!;
    expect(today.mood_scale).toBe(5);
    expect(today.mood_mean).toBe(4);
  });

  it('carries check-in energy and stress — the middle of the day', () => {
    const today = build({
      moods: [checkin({ energy: 4, stress: 8 }), checkin({ id: 'b', energy: 6, stress: 6 })],
    }).slice(-1)[0]!;
    expect(today.checkin_energy_mean).toBe(5);
    expect(today.checkin_stress_mean).toBe(7);
  });

  it('excludes pre-0041 energy and stress rather than averaging a hardcoded 5', () => {
    const today = build({
      moods: [checkin({ moodScale: 5, energy: 5, stress: 5 })],
    }).slice(-1)[0]!;
    expect(today.checkin_energy_mean).toBeNull();
    expect(today.checkin_stress_mean).toBeNull();
  });

  it('is null everywhere on a day with no check-ins', () => {
    const today = build({}).slice(-1)[0]!;
    expect(today.mood_scale).toBeNull();
    expect(today.mood_mean).toBeNull();
    expect(today.checkin_energy_mean).toBeNull();
  });
});

describe('practice vs state', () => {
  it('separates gratitude practice from any state measure', () => {
    const morning: MorningEntry = {
      id: 'm',
      userId: 'u',
      date: TODAY,
      gratitudeList: ['coffee', '  ', 'sun'],
      affirmationsUsed: ['I am here'],
      customAffirmations: [],
      dailyIntention: 'be present',
      createdAt: TODAY,
    };
    const rows = build({ mornings: [morning] });
    const today = rows[rows.length - 1]!;

    expect(today.gratitude_completed).toBe(true);
    // Blank slots are not gratitude.
    expect(today.gratitude_count).toBe(2);
    expect(today.affirmations_completed).toBe(true);
    expect(today.intention_present).toBe(true);
    expect(today.morning_mood).toBeNull();
  });

  it('counts an empty gratitude list as not completed', () => {
    const morning: MorningEntry = {
      id: 'm',
      userId: 'u',
      date: TODAY,
      gratitudeList: ['', ' '],
      affirmationsUsed: [],
      customAffirmations: [],
      dailyIntention: '',
      createdAt: TODAY,
    };
    const today = build({ mornings: [morning] }).slice(-1)[0]!;
    expect(today.gratitude_completed).toBe(false);
    expect(today.intention_present).toBe(false);
  });
});

describe('missingness', () => {
  it('distinguishes a recorded skip from a plain absence', () => {
    const rows = build({ ritualSkips: { [d(1)]: ['evening'] } });
    const skipped = rows.find((r) => r.date === d(1))!;
    const absent = rows.find((r) => r.date === d(2))!;

    expect(skipped.evening_ritual_skipped).toBe(true);
    expect(absent.evening_ritual_skipped).toBe(false);
    // Both have no reflection — the flag is the only thing telling them apart.
    expect(skipped.reflection_completed).toBe(false);
    expect(absent.reflection_completed).toBe(false);
  });

  it('reports entry lag for a catch-up entry', () => {
    const reflection: Reflection = {
      id: 'r',
      userId: 'u',
      date: d(2),
      recordedAt: localAt(TODAY, 9),
      wentWell: 'x',
      challenged: '',
      learned: '',
      createdAt: TODAY,
    };
    const row = build({ reflections: [reflection] }).find((r) => r.date === d(2))!;
    expect(row.evening_entry_lag_days).toBe(2);
  });

  it('reports zero lag for a same-day entry', () => {
    const reflection: Reflection = {
      id: 'r',
      userId: 'u',
      date: TODAY,
      recordedAt: localAt(TODAY, 21),
      wentWell: 'x',
      challenged: '',
      learned: '',
      createdAt: TODAY,
    };
    const row = build({ reflections: [reflection] }).slice(-1)[0]!;
    expect(row.evening_entry_lag_days).toBe(0);
  });
});

describe('tagged constructs', () => {
  it('maps a habit name onto its research construct', () => {
    const rows = build({ habits: [habit({ name: 'Morning meditation', completedDates: [d(0)] })] });
    const today = rows[rows.length - 1]!;
    expect(today.meditation_completed).toBe(true);
    expect(today.exercise_completed).toBe(false);
  });

  it('lets one activity serve two constructs', () => {
    const rows = build({ habits: [habit({ name: 'Walk with a friend', completedDates: [d(0)] })] });
    const today = rows[rows.length - 1]!;
    expect(today.exercise_completed).toBe(true);
    expect(today.social_completed).toBe(true);
  });

  it('does not credit a habit that was scheduled but not completed', () => {
    const rows = build({ habits: [habit({ name: 'Yoga' })] });
    expect(rows[rows.length - 1]!.exercise_completed).toBe(false);
  });

  it('credits a construct from a completed routine step', () => {
    const routine: Routine = {
      id: 'r',
      userId: 'u',
      name: 'Wind-down',
      type: 'evening',
      days: [],
      steps: [{ id: 's1', title: 'Breathwork 5 min' }],
      completedStepIds: [],
      completedDates: [d(0)],
      active: true,
      createdAt: TODAY,
      updatedAt: TODAY,
    };
    expect(build({ routines: [routine] }).slice(-1)[0]!.breathwork_completed).toBe(true);
  });
});

describe('tasks', () => {
  it('counts completions on the local day they were completed, not the due date', () => {
    const task: Task = {
      id: 't',
      userId: 'u',
      title: 'Thing',
      category: 'personal',
      priority: 'none',
      recurrence: 'none',
      dueDate: d(2),
      completed: true,
      completedAt: localAt(TODAY, 14),
      createdAt: TODAY,
      updatedAt: TODAY,
    };
    const rows = build({ tasks: [task] });
    expect(rows.find((r) => r.date === d(2))!.tasks_due).toBe(1);
    expect(rows[rows.length - 1]!.tasks_completed).toBe(1);
  });
});

describe('toResearchCSV', () => {
  it('writes the header in the declared column order', () => {
    expect(toResearchCSV(build({})).split('\n')[0]).toBe(DATASET_COLUMNS.join(','));
  });

  it('writes nulls as empty fields so pandas reads them as NaN', () => {
    const line = toResearchCSV(build({}, 1)).split('\n')[1]!;
    const cells = line.split(',');
    const moodIdx = DATASET_COLUMNS.indexOf('morning_mood');
    expect(cells[moodIdx]).toBe('');
  });

  it('writes booleans as 1/0 so the column stays numeric', () => {
    const rows = build({ ritualSkips: { [TODAY]: ['morning'] } }, 1);
    const cells = toResearchCSV(rows).split('\n')[1]!.split(',');
    expect(cells[DATASET_COLUMNS.indexOf('morning_ritual_skipped')]).toBe('1');
    expect(cells[DATASET_COLUMNS.indexOf('evening_ritual_skipped')]).toBe('0');
  });

  it('joins context kinds with a semicolon, not a comma', () => {
    const rows = build(
      {
        context: [
          { id: 'c1', userId: 'u', date: TODAY, kind: 'illness', createdAt: TODAY },
          { id: 'c2', userId: 'u', date: TODAY, kind: 'travel', createdAt: TODAY },
        ],
      },
      1,
    );
    const line = toResearchCSV(rows).split('\n')[1]!;
    expect(line).toContain('illness;travel');
    // One row must stay one line with the declared number of fields.
    expect(line.split(',')).toHaveLength(DATASET_COLUMNS.length);
  });

  it('quotes a field containing a comma', () => {
    // No current column can contain one, but the escaping is what guarantees
    // that stays true if a note column is ever added.
    const rows = build({}, 1);
    rows[0]!.timezone = 'Weird,Zone';
    expect(toResearchCSV(rows)).toContain('"Weird,Zone"');
  });
});
