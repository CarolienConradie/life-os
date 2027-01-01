import { EVENING_STATE_VARIABLES, MORNING_STATE_VARIABLES } from '@/constants/dailyState';
import {
  constructsFor,
  RESEARCH_CONSTRUCTS,
  type ResearchConstruct,
} from '@/constants/researchTags';
import type {
  AppDay,
  DailyStateCheckIn,
  DayContext,
  DayContextKind,
  Habit,
  HealthDay,
  HealthMetric,
  IntentionLived,
  ISODateString,
  ISODateTimeString,
  MoodCheckIn,
  MorningEntry,
  Reflection,
  Routine,
  StateMeasure,
  Task,
} from '@/types';

import { addDays, isWeekend, localDayOf, todayISO, toISODate } from '../date';
import { habitStart } from '../habitLife';
import { startOn, swapOn } from '../routineHistory';
import { routinePlannedTime } from '../routineStatus';
import { isHabitDueOn, isPeriodComplete, skipOn } from '../streak';

/**
 * The research dataset: one row per local calendar day.
 *
 * Implemented once, here, as a pure function, not as a `daily_logs` table and
 * not as a SQL view. LifeOS is local-first and must work offline, so the
 * dataset has to be derivable on-device from the stores; the export is this
 * function's output serialised. A second SQL implementation would be a second
 * source of truth to keep in step.
 *
 * Three rules hold everywhere in this file:
 *
 *   1. **Nothing is imputed.** A missing value is `null`, never a zero and
 *      never a mid-scale default. `habit_completion_rate` is `null` on a day
 *      with no scheduled habits, because "no habits due" is not "0% done".
 *   2. **Nothing is composited.** No wellbeing score, no index, no weighted
 *      average across constructs. The columns go out as measured.
 *   3. **Provenance travels with the data.** Coverage counts, recorded-at
 *      timestamps and source flags are columns, so no analysis has to assume
 *      a blank is a blank for the reason it hopes.
 */

export interface DailyObservation extends Record<HealthColumn, number | null> {
  /**
   * Which subject this row belongs to.
   *
   * The study has two participants, so a row is only interpretable alongside
   * the person it describes. Carried per row rather than only in the file
   * header so two exports can be concatenated into one dataframe without
   * losing track of whose day is whose.
   */
  subject_id: string | null;
  date: ISODateString;
  day_of_week: number;
  is_weekend: boolean;
  timezone: string | null;

  // State: morning slot
  morning_mood: number | null;
  morning_energy: number | null;
  morning_stress: number | null;
  morning_anxiety: number | null;
  morning_motivation: number | null;
  morning_sleep_quality: number | null;
  morning_restedness: number | null;
  morning_connection: number | null;

  // State: evening slot
  evening_mood: number | null;
  evening_energy: number | null;
  evening_stress: number | null;
  evening_anxiety: number | null;
  evening_loneliness: number | null;
  evening_life_satisfaction: number | null;
  evening_self_efficacy: number | null;
  evening_self_trust: number | null;
  evening_agency: number | null;
  evening_meaning: number | null;
  evening_connection: number | null;

  // State: momentary (mood check-ins), summarised and never merged in
  /** Every check-in that day, whichever scale it was answered on. */
  mood_checkin_count: number;
  /**
   * The scale the `mood_*` figures below are on: 10 since migration 0041, 5 for
   * days answered before it, null when there were no check-ins.
   *
   * On the rare day that mixes both, only the current-scale rows are
   * summarised: averaging a 1–5 and a 1–10 answer together would produce a
   * number that is on neither scale.
   */
  mood_scale: number | null;
  mood_mean: number | null;
  mood_min: number | null;
  mood_max: number | null;
  mood_first_at: ISODateTimeString | null;
  mood_last_at: ISODateTimeString | null;
  /**
   * Energy and stress as reported *in check-ins*: the middle of the day, which
   * neither ritual can see.
   *
   * Null before migration 0041: those columns were written as a hardcoded 5 on
   * every check-in and were never actually asked, so they are excluded rather
   * than averaged into a fictitious midday reading.
   */
  checkin_energy_mean: number | null;
  checkin_stress_mean: number | null;

  // Practice
  gratitude_completed: boolean;
  gratitude_count: number;
  affirmations_completed: boolean;
  affirmations_count: number;

  // Intention
  intention_present: boolean;
  intention_length: number;

  // Reflection
  reflection_completed: boolean;
  intention_lived: IntentionLived | null;

  // Behaviour
  habits_scheduled: number;
  habits_completed: number;
  habits_skipped_excused: number;
  habits_skipped_owned: number;
  habit_completion_rate: number | null;

  routines_scheduled: number;
  routines_completed: number;
  routines_skipped: number;
  /** Routines stood down that day because a different one ran in their place.
   *  Disjoint from `routines_skipped`: the slot was used, so pooling the two
   *  would make a person who always runs *something* indistinguishable from one
   *  who runs nothing. Fills forward only, from migration 0045. */
  routines_replaced: number;
  /** Routines started that day with a recorded start time, and the median
   *  minutes between the planned time and the actual one (negative = early).
   *  Null when no start on that day carried both. Only from 0045: an absent
   *  start is unrecorded, never on time. */
  routines_started: number;
  routine_start_drift_median: number | null;
  routine_completion_rate: number | null;

  tasks_due: number;
  tasks_completed: number;
  tasks_overdue: number;
  task_completion_rate: number | null;
  first_task_completed_at: ISODateTimeString | null;
  last_task_completed_at: ISODateTimeString | null;

  // TAGGED CONSTRUCTS (see constants/researchTags.ts)
  exercise_completed: boolean;
  meditation_completed: boolean;
  breathwork_completed: boolean;
  social_completed: boolean;

  // Context
  context_kinds: DayContextKind[];

  // MISSINGNESS + PROVENANCE
  morning_ritual_skipped: boolean;
  evening_ritual_skipped: boolean;
  morning_state_coverage: number; // 0–8 answered
  evening_state_coverage: number; // 0–11 answered
  morning_state_recorded_at: ISODateTimeString | null;
  evening_state_recorded_at: ISODateTimeString | null;
  morning_state_source: string | null;
  evening_state_source: string | null;
  /**
   * Milliseconds the check-in screen was open and foregrounded before saving
   * (migration 0050), raw. Null for an interrupted or edited check-in and for
   * anything before timing began, never estimated. The rules for what counts
   * as rushed or left open live in `utils/analytics/responseQuality.ts`; the
   * export carries the measurement so a notebook can apply its own.
   */
  morning_state_duration_ms: number | null;
  evening_state_duration_ms: number | null;
  /** Lag in days between the day an entry is about and the day it was written. */
  morning_entry_lag_days: number | null;
  evening_entry_lag_days: number | null;
  /**
   * Whether the app was open at all on this day (migration 0049).
   *
   * The column every other missingness column needed: a day with nothing in it
   * is only evidence about behaviour if the person was there to record
   * something. `null`, not `false`, for any day before the open log began:
   * absence of a row is not absence of the person.
   */
  app_opened: boolean | null;
  /** Earliest foreground on this day, across devices. */
  first_open_at: ISODateTimeString | null;
  /** Whether the person recorded that the day had nothing more to log. A
   *  decision, and the counterpart to `app_opened`: together they separate
   *  "nothing happened" from "nobody was looking". */
  day_closed: boolean;
}

/** Apple Health's figures (migration 0073), each with its unit in the name. */
const HEALTH_COLUMNS = {
  health_asleep_min: 'asleep',
  health_deep_min: 'deep',
  health_rem_min: 'rem',
  health_core_min: 'core',
  health_awake_min: 'awake',
  health_bedtime_min: 'bedtime',
  health_wake_min: 'wakeTime',
  health_steps: 'steps',
  health_distance_km: 'distance',
  health_flights: 'flights',
  health_active_kcal: 'activeEnergy',
  health_resting_kcal: 'restingEnergy',
  health_exercise_min: 'exercise',
  health_stand_hours: 'standHours',
  health_daylight_min: 'daylight',
  health_mindful_min: 'mindful',
  health_resting_hr: 'restingHeartRate',
  health_mean_hr: 'heartRate',
  health_walking_hr: 'walkingHeartRate',
  health_hrv_ms: 'heartRateVariability',
  health_respiratory_rate: 'respiratoryRate',
  health_blood_oxygen_pct: 'bloodOxygen',
  health_wrist_temp_c: 'wristTemperature',
  health_vo2_max: 'cardioFitness',
  health_weight_kg: 'weight',
} as const satisfies Record<string, HealthMetric>;

type HealthColumn = keyof typeof HEALTH_COLUMNS;
const HEALTH_COLUMN_NAMES = Object.keys(HEALTH_COLUMNS) as HealthColumn[];

const healthColumns = (day: HealthDay | undefined) =>
  Object.fromEntries(
    HEALTH_COLUMN_NAMES.map((column) => [column, day?.metrics[HEALTH_COLUMNS[column]] ?? null]),
  ) as Record<HealthColumn, number | null>;

export interface ResearchDatasetInput {
  state: DailyStateCheckIn[];
  mornings: MorningEntry[];
  reflections: Reflection[];
  moods: MoodCheckIn[];
  habits: Habit[];
  routines: Routine[];
  tasks: Task[];
  context: DayContext[];
  /** date → skipped rituals, from `ritualSkipStore`. */
  ritualSkips: Record<string, ('morning' | 'midday' | 'evening')[]>;
  /** date → what the app knows about the day itself, from `appDayStore`. */
  appDays?: Record<string, AppDay>;
  /** date → what Apple Health recorded, from `healthStore`. */
  health?: Record<string, HealthDay>;
  /** The account whose data this is. Becomes the `subject_id` column. */
  subjectId?: string | null;
}

/** Column order for the CSV. Also the canonical field list. */
export const DATASET_COLUMNS: (keyof DailyObservation)[] = [
  'subject_id',
  'date',
  'day_of_week',
  'is_weekend',
  'timezone',
  'morning_mood',
  'morning_energy',
  'morning_stress',
  'morning_anxiety',
  'morning_motivation',
  'morning_sleep_quality',
  'morning_restedness',
  'morning_connection',
  'evening_mood',
  'evening_energy',
  'evening_stress',
  'evening_anxiety',
  'evening_loneliness',
  'evening_life_satisfaction',
  'evening_self_efficacy',
  'evening_self_trust',
  'evening_agency',
  'evening_meaning',
  'evening_connection',
  'mood_checkin_count',
  'mood_scale',
  'mood_mean',
  'mood_min',
  'mood_max',
  'mood_first_at',
  'mood_last_at',
  'checkin_energy_mean',
  'checkin_stress_mean',
  'gratitude_completed',
  'gratitude_count',
  'affirmations_completed',
  'affirmations_count',
  'intention_present',
  'intention_length',
  'reflection_completed',
  'intention_lived',
  'habits_scheduled',
  'habits_completed',
  'habits_skipped_excused',
  'habits_skipped_owned',
  'habit_completion_rate',
  'routines_scheduled',
  'routines_completed',
  'routines_skipped',
  'routines_replaced',
  'routines_started',
  'routine_start_drift_median',
  'routine_completion_rate',
  'tasks_due',
  'tasks_completed',
  'tasks_overdue',
  'task_completion_rate',
  'first_task_completed_at',
  'last_task_completed_at',
  'exercise_completed',
  'meditation_completed',
  'breathwork_completed',
  'social_completed',
  'context_kinds',
  'morning_ritual_skipped',
  'evening_ritual_skipped',
  'morning_state_coverage',
  'evening_state_coverage',
  'morning_state_recorded_at',
  'evening_state_recorded_at',
  'morning_state_source',
  'evening_state_source',
  'morning_state_duration_ms',
  'evening_state_duration_ms',
  'morning_entry_lag_days',
  'evening_entry_lag_days',
  'app_opened',
  'first_open_at',
  'day_closed',
  ...HEALTH_COLUMN_NAMES,
];

const MORNING_MEASURES = MORNING_STATE_VARIABLES.map((v) => v.id);
const EVENING_MEASURES = EVENING_STATE_VARIABLES.map((v) => v.id);

function answered(entry: DailyStateCheckIn | undefined, measures: StateMeasure[]): number {
  if (!entry) return 0;
  return measures.filter((m) => entry[m] != null).length;
}

function measure(entry: DailyStateCheckIn | undefined, key: StateMeasure): number | null {
  return entry?.[key] ?? null;
}

/** Whole days between the day an entry is about and the day it was written. */
function lagDays(date: ISODateString, recordedAt?: ISODateTimeString): number | null {
  if (!recordedAt) return null;
  const written = toISODate(new Date(recordedAt));
  let n = 0;
  let cursor = date;
  // Walk forward rather than subtracting timestamps: `date` is a local calendar
  // day and `recordedAt` an instant, so a naive difference is off by the
  // timezone offset.
  while (cursor < written && n < 400) {
    cursor = addDays(cursor, 1);
    n += 1;
  }
  return cursor === written ? n : null;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * Whether a construct was done on `date`, via any completed habit or fully
 * completed routine whose name maps to it.
 *
 * Returns a plain boolean rather than null-when-unknown: an activity you never
 * named and never logged is indistinguishable from one you did not do, and
 * pretending otherwise would put a null in every row. The limitation is real
 * and documented rather than encoded.
 */
function constructDone(
  construct: ResearchConstruct,
  date: ISODateString,
  habits: Habit[],
  routines: Routine[],
): boolean {
  const habitHit = habits.some(
    (h) => constructsFor(h.name).includes(construct) && isPeriodComplete(h, date),
  );
  if (habitHit) return true;
  return routines.some(
    (r) =>
      (r.completedDates ?? []).includes(date) &&
      (constructsFor(r.name).includes(construct) ||
        r.steps.some((s) => constructsFor(s.title).includes(construct))),
  );
}

/**
 * Build the daily dataset for the `days` days ending at `today`, oldest first.
 *
 * Oldest-first because that is what a time series wants; every UI surface in
 * the app sorts newest-first, and the two should not be confused.
 */
export function buildResearchDataset(
  input: ResearchDatasetInput,
  days: number,
  today: ISODateString = todayISO(),
): DailyObservation[] {
  const appDays = input.appDays ?? {};
  // The open log only fills forward (migration 0049). Before its first row the
  // app's presence is unknown rather than false.
  const openLogBegins = Object.keys(appDays).sort()[0] ?? null;
  const stateByKey = new Map(input.state.map((s) => [`${s.eventDate}#${s.slot}`, s]));
  const morningByDate = new Map(input.mornings.map((m) => [m.date, m]));
  const reflectionByDate = new Map(input.reflections.map((r) => [r.date, r]));

  const moodsByDate = new Map<string, MoodCheckIn[]>();
  for (const m of input.moods) {
    moodsByDate.set(m.date, [...(moodsByDate.get(m.date) ?? []), m]);
  }

  const contextByDate = new Map<string, DayContextKind[]>();
  for (const c of input.context) {
    const current = contextByDate.get(c.date) ?? [];
    if (!current.includes(c.kind)) contextByDate.set(c.date, [...current, c.kind]);
  }

  // Task completions are keyed by the *local* day of `completedAt`, not by due
  // date: "what did I finish today" is the behavioural fact.
  const completionsByDate = new Map<string, ISODateTimeString[]>();
  for (const t of input.tasks) {
    if (!t.completed || !t.completedAt) continue;
    const d = toISODate(new Date(t.completedAt));
    completionsByDate.set(d, [...(completionsByDate.get(d) ?? []), t.completedAt]);
  }

  const activeHabits = input.habits.filter((h) => !h.archived && h.kind !== 'quit');
  const activeRoutines = input.routines.filter((r) => r.active);

  const out: DailyObservation[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDays(today, -i);
    const morningState = stateByKey.get(`${date}#morning`);
    const eveningState = stateByKey.get(`${date}#evening`);
    const morning = morningByDate.get(date);
    const reflection = reflectionByDate.get(date);
    const dayMoods = moodsByDate.get(date) ?? [];
    const skips = input.ritualSkips[date] ?? [];
    const appDay = appDays[date];

    // habits
    // A habit cannot have been due before it existed. Without this a habit
    // created on the last day of the window contributed a scheduled miss to
    // every earlier row: the same manufactured miss the analytics roll-up
    // refuses (`utils/analytics/habits.ts`), in the file the notebook reads.
    const scheduled = activeHabits.filter((h) => habitStart(h) <= date && isHabitDueOn(h, date));
    const completed = scheduled.filter((h) => isPeriodComplete(h, date));
    const excused = scheduled.filter((h) => skipOn(h, date) === 'excused');
    const owned = scheduled.filter((h) => skipOn(h, date) === 'miss');

    // routines
    const jsDay = new Date(`${date}T00:00:00`).getDay();
    const routinesDue = activeRoutines.filter(
      (r) =>
        localDayOf(r.createdAt) <= date &&
        !r.onDemand &&
        (r.days.length === 0 || r.days.includes(jsDay)),
    );
    const routinesDone = routinesDue.filter((r) => (r.completedDates ?? []).includes(date));
    const routinesSkipped = routinesDue.filter((r) => (r.skippedDates ?? []).includes(date));
    const routinesReplaced = routinesDue.filter((r) => !!swapOn(r, date));
    // Start times only exist from migration 0045, and only for a day the
    // routine actually began: a day it was skipped or replaced contributes
    // nothing here rather than a zero.
    const routineDrifts = activeRoutines.flatMap((r) => {
      if ((r.skippedDates ?? []).includes(date) || swapOn(r, date)) return [];
      const start = startOn(r.startLog, date);
      if (!start) return [];
      const planned = minutesOfClock(start.plannedTime ?? routinePlannedTime(r));
      const began = new Date(start.at);
      if (planned === null) return [];
      return [began.getHours() * 60 + began.getMinutes() - planned];
    });

    // tasks
    const due = input.tasks.filter((t) => t.dueDate === date);
    const doneToday = completionsByDate.get(date) ?? [];
    const sortedCompletions = [...doneToday].sort();
    const overdue = input.tasks.filter((t) => t.dueDate && t.dueDate < date && !t.completed).length;

    // Summarise one scale only. Prefer the current one; a day with nothing but
    // legacy check-ins is still reportable, on its own scale, clearly labelled.
    const currentScale = dayMoods.filter((m) => (m.moodScale ?? 5) === 10);
    const scored = currentScale.length > 0 ? currentScale : dayMoods;
    const moodScale = dayMoods.length === 0 ? null : currentScale.length > 0 ? 10 : 5;
    const moodValues = scored.map((m) => m.mood);
    const moodTimes = dayMoods.map((m) => m.timestamp).sort();

    // Only check-ins that actually asked. Pre-0041 rows hold a hardcoded 5.
    const asked = dayMoods.filter((m) => (m.moodScale ?? 5) === 10);
    const energyValues = asked.map((m) => m.energy).filter((v): v is number => v != null);
    const stressValues = asked.map((m) => m.stress).filter((v): v is number => v != null);

    const gratitudeCount = (morning?.gratitudeList ?? []).filter((g) => g.trim()).length;
    const affirmationCount = (morning?.affirmationsUsed ?? []).length;
    const intention = morning?.dailyIntention?.trim() ?? '';

    out.push({
      subject_id: input.subjectId ?? null,
      date,
      day_of_week: jsDay,
      is_weekend: isWeekend(date),
      timezone: morningState?.timezone ?? eveningState?.timezone ?? morning?.timezone ?? null,

      morning_mood: measure(morningState, 'mood'),
      morning_energy: measure(morningState, 'energy'),
      morning_stress: measure(morningState, 'stress'),
      morning_anxiety: measure(morningState, 'anxiety'),
      morning_motivation: measure(morningState, 'motivation'),
      morning_sleep_quality: measure(morningState, 'sleepQuality'),
      morning_restedness: measure(morningState, 'restedness'),
      morning_connection: measure(morningState, 'connection'),

      evening_mood: measure(eveningState, 'mood'),
      evening_energy: measure(eveningState, 'energy'),
      evening_stress: measure(eveningState, 'stress'),
      evening_anxiety: measure(eveningState, 'anxiety'),
      evening_loneliness: measure(eveningState, 'loneliness'),
      evening_life_satisfaction: measure(eveningState, 'lifeSatisfaction'),
      evening_self_efficacy: measure(eveningState, 'selfEfficacy'),
      evening_self_trust: measure(eveningState, 'selfTrust'),
      evening_agency: measure(eveningState, 'agency'),
      evening_meaning: measure(eveningState, 'meaning'),
      evening_connection: measure(eveningState, 'connection'),

      mood_checkin_count: dayMoods.length,
      mood_scale: moodScale,
      mood_mean: mean(moodValues),
      mood_min: moodValues.length ? Math.min(...moodValues) : null,
      mood_max: moodValues.length ? Math.max(...moodValues) : null,
      mood_first_at: moodTimes[0] ?? null,
      mood_last_at: moodTimes[moodTimes.length - 1] ?? null,
      checkin_energy_mean: mean(energyValues),
      checkin_stress_mean: mean(stressValues),

      gratitude_completed: gratitudeCount > 0,
      gratitude_count: gratitudeCount,
      affirmations_completed: affirmationCount > 0,
      affirmations_count: affirmationCount,

      intention_present: intention.length > 0,
      intention_length: intention.length,

      reflection_completed: !!reflection,
      intention_lived: reflection?.intentionLived ?? null,

      habits_scheduled: scheduled.length,
      habits_completed: completed.length,
      habits_skipped_excused: excused.length,
      habits_skipped_owned: owned.length,
      // null, not 0: a day with nothing scheduled has no rate to report.
      habit_completion_rate: scheduled.length ? completed.length / scheduled.length : null,

      routines_scheduled: routinesDue.length,
      routines_completed: routinesDone.length,
      routines_skipped: routinesSkipped.length,
      routines_replaced: routinesReplaced.length,
      routines_started: routineDrifts.length,
      routine_start_drift_median: medianOf(routineDrifts),
      routine_completion_rate: routinesDue.length ? routinesDone.length / routinesDue.length : null,

      tasks_due: due.length,
      tasks_completed: doneToday.length,
      tasks_overdue: overdue,
      task_completion_rate: due.length ? due.filter((t) => t.completed).length / due.length : null,
      first_task_completed_at: sortedCompletions[0] ?? null,
      last_task_completed_at: sortedCompletions[sortedCompletions.length - 1] ?? null,

      exercise_completed: constructDone('exercise', date, activeHabits, activeRoutines),
      meditation_completed: constructDone('meditation', date, activeHabits, activeRoutines),
      breathwork_completed: constructDone('breathwork', date, activeHabits, activeRoutines),
      social_completed: constructDone('social', date, activeHabits, activeRoutines),

      context_kinds: contextByDate.get(date) ?? [],

      morning_ritual_skipped: skips.includes('morning'),
      evening_ritual_skipped: skips.includes('evening'),
      morning_state_coverage: answered(morningState, MORNING_MEASURES),
      evening_state_coverage: answered(eveningState, EVENING_MEASURES),
      morning_state_recorded_at: morningState?.recordedAt ?? null,
      evening_state_recorded_at: eveningState?.recordedAt ?? null,
      morning_state_source: morningState?.source ?? null,
      evening_state_source: eveningState?.source ?? null,
      morning_state_duration_ms: morningState?.durationMs ?? null,
      evening_state_duration_ms: eveningState?.durationMs ?? null,
      morning_entry_lag_days: lagDays(date, morning?.recordedAt),
      evening_entry_lag_days: lagDays(date, reflection?.recordedAt),
      // `null` before the open log begins: no row means nothing was watching
      // that day, which is not the same as the app being closed all of it.
      app_opened: openLogBegins !== null && date >= openLogBegins ? !!appDay?.firstOpenAt : null,
      first_open_at: appDay?.firstOpenAt ?? null,
      day_closed: !!appDay?.closedAt,
      ...healthColumns(input.health?.[date]),
    });
  }
  return out;
}

/** Escape one CSV field per RFC 4180. */
function csvCell(value: unknown): string {
  if (value == null) return ''; // null and undefined both export as empty
  if (Array.isArray(value)) return csvCell(value.join(';'));
  if (typeof value === 'boolean') return value ? '1' : '0';
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Wide-format CSV: one row per day, one column per variable.
 *
 * Booleans go out as 1/0 and nulls as empty fields, which is what pandas'
 * `read_csv` wants: an empty field becomes `NaN`, and the column keeps a
 * numeric dtype instead of turning into a string of "true"/"false"/"".
 */
export function toResearchCSV(rows: DailyObservation[]): string {
  const header = DATASET_COLUMNS.join(',');
  const body = rows.map((row) => DATASET_COLUMNS.map((c) => csvCell(row[c])).join(','));
  return [header, ...body].join('\n');
}

export { RESEARCH_CONSTRUCTS };

/** 'HH:mm' → minutes past midnight, or null for anything unparseable, so a
 *  malformed time drops out of the drift rather than becoming midnight, which
 *  would export every start as twelve hours late. */
function minutesOfClock(hhmm: string | undefined): number | null {
  if (!hhmm) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const hours = Number(m[1]);
  const mins = Number(m[2]);
  if (hours > 23 || mins > 59) return null;
  return hours * 60 + mins;
}

/** Median, or null for an empty set, never 0, which would read as "started
 *  exactly on time" on a day with no start at all. */
function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1]! + sorted[mid]!) / 2) : sorted[mid]!;
}
