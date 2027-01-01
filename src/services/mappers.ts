import type {
  AppDay,
  CustomCategories,
  CustomCategory,
  DailyStateCheckIn,
  DayContext,
  DayContextKind,
  Emotion,
  FocusArea,
  Habit,
  HabitAmount,
  HabitCadence,
  HabitCategory,
  HabitCompletion,
  HabitMeasure,
  HabitPause,
  HabitSchedule,
  HabitSkip,
  HabitSlip,
  HealthDay,
  IntentionLived,
  MoodCheckIn,
  MorningEntry,
  RecurrenceRule,
  Reflection,
  RitualSkip,
  Routine,
  RoutineStart,
  RoutineStep,
  RoutineStepEvent,
  RoutineSwap,
  RoutineType,
  SkippableRitual,
  StateSlot,
  Task,
  TaskCategory,
  TaskLogEntry,
  TaskMove,
  TaskPriority,
  TaskRecurrence,
  TaskReminder,
  TaskStep,
  TimeOfDay,
  UserProfile,
  WellnessPriority,
} from '@/types';
import type {
  AppDayRow,
  DailyStateCheckInRow,
  DayContextRow,
  HabitRow,
  HealthDayRow,
  MoodCheckInRow,
  MorningEntryRow,
  ProfileRow,
  ReflectionRow,
  RitualSkipRow,
  RoutineRow,
  TaskRow,
} from '@/types/database';
import { parseRoutineReminder } from '@/utils/routineReminder.ts';
import { parseSkipLog } from '@/utils/routineSkip.ts';

/**
 * Row → domain mappers. Each one is the single place a snake_case database row
 * becomes a camelCase app model. Insert/update payloads are built inline by the
 * services, which keeps the optimistic local shape and the wire shape close.
 */

/** Every category surface, in the order they're stored. */
const CATEGORY_SURFACES = ['task', 'habit', 'routine'] as const;

/**
 * `profiles.custom_categories` is free-form jsonb, so it can legitimately be
 * `{}` (a row from before migration 0035) or carry a surface this build doesn't
 * know. Normalise to the full three-key shape and drop entries missing the
 * fields the UI needs, so no caller has to defend against a partial object.
 */
export function mapCustomCategories(raw: Record<string, unknown> | null): CustomCategories {
  const out: CustomCategories = { task: [], habit: [], routine: [] };
  if (!raw) return out;
  for (const surface of CATEGORY_SURFACES) {
    const list = raw[surface];
    if (!Array.isArray(list)) continue;
    out[surface] = list.filter(
      (c): c is CustomCategory =>
        !!c &&
        typeof c === 'object' &&
        typeof (c as CustomCategory).id === 'string' &&
        typeof (c as CustomCategory).label === 'string',
    );
  }
  return out;
}

/** The account's saved task views (0070): kept only with a list of views and
 *  a time they were changed; each view needs an id and a name. */
function parseTaskViews(raw: unknown): UserProfile['taskViews'] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.views) || typeof r.updatedAt !== 'string') return null;
  const views = r.views.filter(
    (v): v is Record<string, unknown> =>
      !!v &&
      typeof v === 'object' &&
      typeof (v as Record<string, unknown>).id === 'string' &&
      typeof (v as Record<string, unknown>).name === 'string',
  );
  return { views, updatedAt: r.updatedAt };
}

export function mapProfile(row: ProfileRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    focusAreas: (row.focus_areas ?? []) as FocusArea[],
    preferredRoutineTimes: (row.preferred_routine_times ?? []) as TimeOfDay[],
    habitGoal: row.habit_goal ?? 3,
    wellnessPriorities: (row.wellness_priorities ?? []) as WellnessPriority[],
    customAffirmations: row.custom_affirmations ?? [],
    favoriteAffirmations: row.favorite_affirmations ?? [],
    customCategories: mapCustomCategories(row.custom_categories),
    reminderPrefs:
      row.reminder_prefs &&
      typeof row.reminder_prefs === 'object' &&
      !Array.isArray(row.reminder_prefs)
        ? row.reminder_prefs
        : null,
    taskViews: parseTaskViews(row.task_views),
    onboardingComplete: row.onboarding_complete,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function profileToRow(profile: Partial<UserProfile>): Partial<ProfileRow> {
  const row: Partial<ProfileRow> = {};
  if (profile.id !== undefined) row.id = profile.id;
  if (profile.email !== undefined) row.email = profile.email;
  if (profile.displayName !== undefined) row.display_name = profile.displayName;
  if (profile.focusAreas !== undefined) row.focus_areas = profile.focusAreas;
  if (profile.preferredRoutineTimes !== undefined)
    row.preferred_routine_times = profile.preferredRoutineTimes;
  if (profile.habitGoal !== undefined) row.habit_goal = profile.habitGoal;
  if (profile.wellnessPriorities !== undefined)
    row.wellness_priorities = profile.wellnessPriorities;
  if (profile.customAffirmations !== undefined)
    row.custom_affirmations = profile.customAffirmations;
  if (profile.favoriteAffirmations !== undefined)
    row.favorite_affirmations = profile.favoriteAffirmations;
  if (profile.customCategories !== undefined)
    row.custom_categories = profile.customCategories as unknown as Record<string, unknown>;
  if (profile.reminderPrefs !== undefined) row.reminder_prefs = profile.reminderPrefs;
  if (profile.taskViews !== undefined) {
    row.task_views = profile.taskViews as unknown as Record<string, unknown> | null;
  }
  if (profile.onboardingComplete !== undefined)
    row.onboarding_complete = profile.onboardingComplete;
  row.updated_at = new Date().toISOString();
  return row;
}

export function mapTask(row: TaskRow): Task {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description ?? undefined,
    category: (row.category ?? 'personal') as TaskCategory,
    priority: row.priority as TaskPriority,
    recurrence: (row.recurrence ?? 'none') as TaskRecurrence,
    dueDate: row.due_date ?? undefined,
    completed: row.completed,
    completedAt: row.completed_at,
    completionLog: parseCompletionLog(row.completion_log),
    steps: parseSteps(row.steps),
    moves: parseMoves(row.moves),
    recurrenceRule: parseRecurrenceRule(row.recurrence_rule),
    reminders: parseReminders(row.reminders),
    section: row.section || undefined,
    tags:
      row.tags && row.tags.length > 0 ? row.tags.filter((t) => typeof t === 'string') : undefined,
    estimateMinutes: row.estimate_minutes ?? undefined,
    dueTime: row.due_time ?? undefined,
    reminderEnabled: row.reminder_enabled ?? undefined,
    recurrenceDays: row.recurrence_days ?? undefined,
    recurrenceAnchorDay: row.recurrence_anchor_day ?? undefined,
    sortIndex: row.sort_index ?? undefined,
    plannedOn: row.planned_on ?? undefined,
    ...(row.someday && { someday: true }),
    overrides:
      row.overrides && typeof row.overrides === 'object' && Object.keys(row.overrides).length > 0
        ? (row.overrides as Task['overrides'])
        : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** A task's steps from the jsonb column: each needs an id and a title. */
function parseSteps(raw: unknown): TaskStep[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw
    .filter(
      (e): e is TaskStep =>
        typeof e === 'object' &&
        e !== null &&
        typeof (e as TaskStep).id === 'string' &&
        typeof (e as TaskStep).title === 'string',
    )
    .map((e) => ({
      id: e.id,
      title: e.title,
      ...(typeof e.doneOn === 'string' && { doneOn: e.doneOn }),
    }));
  return valid.length > 0 ? valid : undefined;
}

/** A task's moves from the jsonb column (0066): each needs a field, a from
 *  and an at. Absent before the migration, or for a task never moved. */
function parseMoves(raw: unknown): TaskMove[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw
    .filter(
      (e): e is TaskMove =>
        typeof e === 'object' &&
        e !== null &&
        ((e as TaskMove).field === 'due' || (e as TaskMove).field === 'planned') &&
        typeof (e as TaskMove).from === 'string' &&
        typeof (e as TaskMove).at === 'string',
    )
    .map((e) => ({
      field: e.field,
      from: e.from,
      ...(typeof e.to === 'string' && { to: e.to }),
      at: e.at,
    }));
  return valid.length > 0 ? valid : undefined;
}

const CLOCK = /^\d{2}:\d{2}$/;

/** A task's reminders from the jsonb column (0068), each kept only when
 *  whole. Absent before the migration, or for "at the time" alone, which
 *  `reminder_enabled` says. */
function parseReminders(raw: unknown): TaskReminder[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid: TaskReminder[] = [];
  for (const e of raw as Record<string, unknown>[]) {
    if (!e || typeof e !== 'object') continue;
    if (e.kind === 'before' && isInt(e.minutes) && e.minutes >= 0) {
      valid.push({ kind: 'before', minutes: e.minutes });
    } else if (e.kind === 'dayBefore' && typeof e.at === 'string' && CLOCK.test(e.at)) {
      valid.push({ kind: 'dayBefore', at: e.at });
    } else if (e.kind === 'once' && typeof e.at === 'string' && !Number.isNaN(Date.parse(e.at))) {
      valid.push({ kind: 'once', at: e.at });
    }
  }
  return valid.length > 0 ? valid : undefined;
}

const RULE_FREQS = ['day', 'week', 'month', 'year'] as const;
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** A task's repeat rule from the jsonb column (0067), kept only when whole: a
 *  known freq, a positive step and a start. Anything else reads as no rule, and
 *  the task falls back to its preset. */
function parseRecurrenceRule(raw: unknown): RecurrenceRule | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const freq = RULE_FREQS.find((f) => f === r.freq);
  if (!freq || !isInt(r.every) || r.every < 1 || typeof r.start !== 'string') return undefined;
  const weekdays = Array.isArray(r.weekdays)
    ? r.weekdays.filter((d): d is number => isInt(d) && d >= 0 && d <= 6)
    : [];
  return {
    freq,
    every: r.every,
    start: r.start,
    ...(weekdays.length > 0 && { weekdays }),
    ...(isInt(r.monthDay) && { monthDay: r.monthDay }),
    ...(isInt(r.nth) && isInt(r.weekday) && { nth: r.nth, weekday: r.weekday }),
    ...(r.fromDone === true && { fromDone: true }),
    ...(typeof r.until === 'string' && { until: r.until }),
    ...(isInt(r.count) && r.count > 0 && { count: r.count }),
  };
}

/** Safely parse the jsonb completion_log from the DB. */
function parseCompletionLog(raw: unknown): TaskLogEntry[] | undefined {
  if (!raw) return undefined;
  if (Array.isArray(raw)) {
    const valid = raw.filter(
      (e): e is TaskLogEntry =>
        typeof e === 'object' &&
        e !== null &&
        typeof (e as TaskLogEntry).date === 'string' &&
        typeof (e as TaskLogEntry).status === 'string' &&
        typeof (e as TaskLogEntry).completedAt === 'string',
    );
    return valid.length > 0 ? valid : undefined;
  }
  return undefined;
}

export function mapHabit(row: HabitRow): Habit {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description ?? undefined,
    icon: row.icon,
    color: row.color,
    category: (row.category ?? 'health') as HabitCategory,
    cadence: row.cadence as HabitCadence,
    targetPerPeriod: row.target_per_period,
    unit: row.unit ?? undefined,
    completedDates: row.completed_dates ?? [],
    skips: parseSkips(row.skips),
    completionLog: parseHabitCompletionLog(row.completion_log),
    measure: parseMeasure(row.measure),
    amountLog: parseAmountLog(row.amount_log),
    sortIndex: row.sort_index ?? undefined,
    pauses: parsePauses(row.pauses),
    scheduleLog: parseScheduleLog(row.schedule_log),
    ...(row.kind === 'quit' && {
      kind: 'quit' as const,
      allowance: row.allowance ?? 0,
      slipLog: parseSlipLog(row.slip_log),
    }),
    notes: parseNotes(row.notes),
    ...(row.start_date && ISO_DAY.test(row.start_date) && { startDate: row.start_date }),
    ...(row.end_date && ISO_DAY.test(row.end_date) && { endDate: row.end_date }),
    ...(typeof row.timer_started_at === 'string' &&
      !Number.isNaN(Date.parse(row.timer_started_at)) && {
        timerStartedAt: row.timer_started_at,
      }),
    scheduleDays: row.schedule_days ?? undefined,
    intervalDays: row.interval_days ?? undefined,
    intervalStartDate: row.interval_start_date ?? undefined,
    monthDay: row.month_day ?? undefined,
    nthWeek: row.nth_week ?? undefined,
    nthWeekday: row.nth_weekday ?? undefined,
    reminderEnabled: row.reminder_enabled ?? false,
    reminderTime: row.reminder_time ?? undefined,
    reminderWeekday: row.reminder_weekday ?? undefined,
    archived: row.archived,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Defensive, like `parseSkips`: jsonb is untyped, and a malformed entry must
 *  drop out rather than reach analysis as a completion at an invalid time. */
function parseHabitCompletionLog(raw: unknown): HabitCompletion[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw.filter(
    (e): e is HabitCompletion =>
      typeof e === 'object' &&
      e !== null &&
      typeof (e as HabitCompletion).date === 'string' &&
      typeof (e as HabitCompletion).at === 'string',
  );
  return valid.length > 0 ? valid : undefined;
}

/** A measure is only a measure if it can be met: a positive target and a
 *  unit. Anything else reads as a habit counted in taps. */
function parseMeasure(raw: unknown): HabitMeasure | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const m = raw as HabitMeasure;
  if (m.kind !== 'amount' && m.kind !== 'minutes') return undefined;
  if (typeof m.target !== 'number' || !(m.target > 0)) return undefined;
  if (typeof m.unit !== 'string' || m.unit.length === 0) return undefined;
  return { kind: m.kind, target: m.target, unit: m.unit };
}

function parseAmountLog(raw: unknown): HabitAmount[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw.filter(
    (e): e is HabitAmount =>
      typeof e === 'object' &&
      e !== null &&
      typeof (e as HabitAmount).date === 'string' &&
      typeof (e as HabitAmount).value === 'number' &&
      Number.isFinite((e as HabitAmount).value) &&
      ((e as HabitAmount).at === null || typeof (e as HabitAmount).at === 'string'),
  );
  return valid.length > 0 ? valid : undefined;
}

const PAUSE_REASONS = new Set(['holiday', 'ill', 'break', 'other']);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A pause must have a valid start, and an end that is a day or null. An
 *  unknown reason is dropped, not the pause: the dates are the fact. */
function parsePauses(raw: unknown): HabitPause[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw
    .filter(
      (e): e is HabitPause =>
        typeof e === 'object' &&
        e !== null &&
        typeof (e as HabitPause).from === 'string' &&
        ISO_DAY.test((e as HabitPause).from) &&
        ((e as HabitPause).until === null ||
          (typeof (e as HabitPause).until === 'string' && ISO_DAY.test((e as HabitPause).until!))),
    )
    .map((p) => ({
      from: p.from,
      until: p.until,
      ...(p.reason && PAUSE_REASONS.has(p.reason) && { reason: p.reason }),
      createdAt: typeof p.createdAt === 'string' ? p.createdAt : `${p.from}T00:00:00.000Z`,
    }));
  return valid.length > 0 ? valid : undefined;
}

const CADENCES = new Set([
  'daily',
  'weekly',
  'specificDays',
  'interval',
  'monthly',
  'nthWeekday',
  'perMonth',
  'perDays',
]);

/** An entry needs a start, a cadence it can be read by, and a target. */
function parseScheduleLog(raw: unknown): HabitSchedule[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw.filter(
    (e): e is HabitSchedule =>
      typeof e === 'object' &&
      e !== null &&
      typeof (e as HabitSchedule).from === 'string' &&
      ISO_DAY.test((e as HabitSchedule).from) &&
      CADENCES.has((e as HabitSchedule).cadence) &&
      typeof (e as HabitSchedule).targetPerPeriod === 'number',
  );
  return valid.length > 0 ? [...valid].sort((a, b) => a.from.localeCompare(b.from)) : undefined;
}

/** Day → note, keeping only real days with text; none at all reads as absent. */
function parseNotes(raw: unknown): Record<string, string> | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const notes: Record<string, string> = {};
  for (const [day, text] of Object.entries(raw)) {
    if (ISO_DAY.test(day) && typeof text === 'string' && text.trim()) notes[day] = text;
  }
  return Object.keys(notes).length > 0 ? notes : undefined;
}

function parseSlipLog(raw: unknown): HabitSlip[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw.filter(
    (e): e is HabitSlip =>
      typeof e === 'object' &&
      e !== null &&
      typeof (e as HabitSlip).date === 'string' &&
      ISO_DAY.test((e as HabitSlip).date) &&
      ((e as HabitSlip).at === null || typeof (e as HabitSlip).at === 'string'),
  );
  return valid.length > 0 ? valid : undefined;
}

function parseStepLog(raw: unknown): RoutineStepEvent[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw.filter(
    (e): e is RoutineStepEvent =>
      typeof e === 'object' &&
      e !== null &&
      typeof (e as RoutineStepEvent).date === 'string' &&
      typeof (e as RoutineStepEvent).stepId === 'string' &&
      typeof (e as RoutineStepEvent).at === 'string' &&
      ((e as RoutineStepEvent).status === 'completed' ||
        (e as RoutineStepEvent).status === 'skipped'),
  );
  return valid.length > 0 ? valid : undefined;
}

function parseSkips(raw: unknown): HabitSkip[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw.filter(
    (e): e is HabitSkip =>
      typeof e === 'object' &&
      e !== null &&
      typeof (e as HabitSkip).date === 'string' &&
      typeof (e as HabitSkip).keepStreak === 'boolean',
  );
  return valid.length > 0 ? valid : undefined;
}

/** Start entries need a date and a timestamp to mean anything; a row missing
 *  either is dropped rather than defaulted, so an unreadable entry never becomes
 *  a fabricated start time. */
function parseStartLog(raw: unknown): RoutineStart[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw.filter(
    (e): e is RoutineStart =>
      typeof e === 'object' &&
      e !== null &&
      typeof (e as RoutineStart).date === 'string' &&
      typeof (e as RoutineStart).at === 'string',
  );
  return valid.length > 0 ? valid : undefined;
}

/** A swap without the routine it points at is not a swap. */
function parseSwapLog(raw: unknown): RoutineSwap[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid = raw.filter(
    (e): e is RoutineSwap =>
      typeof e === 'object' &&
      e !== null &&
      typeof (e as RoutineSwap).date === 'string' &&
      typeof (e as RoutineSwap).withRoutineId === 'string',
  );
  return valid.length > 0 ? valid : undefined;
}

export function mapRoutine(row: RoutineRow): Routine {
  const reminder = parseRoutineReminder(row.reminder);
  const skipLog = parseSkipLog(row.skip_log);
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    type: (row.type ?? 'morning') as RoutineType,
    days: Array.isArray(row.days) ? row.days : [],
    steps: (Array.isArray(row.steps) ? row.steps : []) as RoutineStep[],
    completedStepIds: row.completed_step_ids ?? [],
    skippedStepIds: row.skipped_step_ids ?? undefined,
    lastCompletedOn: row.last_completed_on ?? undefined,
    skippedOn: row.skipped_on ?? undefined,
    skippedDates: Array.isArray(row.skipped_dates) ? row.skipped_dates : [],
    completedDates: Array.isArray(row.completed_dates) ? row.completed_dates : [],
    stepLog: parseStepLog(row.step_log),
    startedAt: row.started_at ?? undefined,
    startLog: parseStartLog(row.start_log),
    swapLog: parseSwapLog(row.swap_log),
    backupRoutineId: row.backup_routine_id ?? undefined,
    durationMinutes: row.duration_minutes ?? undefined,
    startTime: row.start_time ?? undefined,
    doneBy: row.done_by ?? undefined,
    ...(row.on_demand && { onDemand: true }),
    ...(reminder && { reminder }),
    ...(skipLog && { skipLog }),
    active: row.active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapMorning(row: MorningEntryRow): MorningEntry {
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    gratitudeList: row.gratitude_list ?? [],
    affirmationsUsed: row.affirmations_used ?? [],
    customAffirmations: row.custom_affirmations ?? [],
    dailyIntention: row.daily_intention ?? '',
    // Rows written before migration 0039 have no `recorded_at`; fall back to
    // created_at, which for those rows was same-day by construction.
    recordedAt: row.recorded_at ?? row.created_at,
    timezone: row.timezone ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
  };
}

export function mapReflection(row: ReflectionRow): Reflection {
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    intentionLived: (row.intention_lived ?? null) as IntentionLived | null,
    wentWell: row.went_well ?? '',
    challenged: row.challenged ?? '',
    learned: row.learned ?? '',
    note: row.note ?? null,
    recordedAt: row.recorded_at ?? row.created_at,
    timezone: row.timezone ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
  };
}

const RITUALS: SkippableRitual[] = ['morning', 'midday', 'evening'];
const STATE_SLOTS: StateSlot[] = ['morning', 'midday', 'evening'];
const CONTEXT_KINDS: DayContextKind[] = [
  'illness',
  'travel',
  'deadline',
  'social',
  'conflict',
  'holiday',
  'good_event',
  'other',
];

/** The app's own record of a date. Null columns stay absent rather than
 *  becoming an empty string or an epoch, "never opened" is an observation. */
export function mapAppDay(row: AppDayRow): AppDay {
  return {
    date: row.date,
    ...(row.first_open_at && { firstOpenAt: row.first_open_at }),
    ...(row.last_open_at && { lastOpenAt: row.last_open_at }),
    ...(row.closed_at && { closedAt: row.closed_at }),
  };
}

export function mapHealthDay(row: HealthDayRow): HealthDay {
  return { date: row.date, metrics: row.metrics ?? {}, workouts: row.workouts ?? [] };
}

export function mapRitualSkip(row: RitualSkipRow): RitualSkip {
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    // Narrow rather than cast: an unknown value from a future schema falls back
    // to 'morning' instead of poisoning the union.
    ritual: RITUALS.includes(row.ritual as SkippableRitual)
      ? (row.ritual as SkippableRitual)
      : 'morning',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapDayContext(row: DayContextRow): DayContext {
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    kind: CONTEXT_KINDS.includes(row.kind as DayContextKind)
      ? (row.kind as DayContextKind)
      : 'other',
    note: row.note ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * `null` is carried through deliberately: it means the question was not
 * answered. Coalescing a missing measure to a mid-scale number would make an
 * unanswered item indistinguishable from a reported one: the exact defect that
 * put imputed values into the historical `wellness_checkins` rows.
 */
export function mapDailyState(row: DailyStateCheckInRow): DailyStateCheckIn {
  return {
    id: row.id,
    userId: row.user_id,
    eventDate: row.event_date,
    // Narrowed against every slot the table allows. This read `evening` or else
    // `morning` from before migration 0044 made midday a slot of its own, and
    // nobody updated it: every midday row pulled from the server arrived as a
    // morning one, collided with the real morning entry on the (date, slot)
    // key, and the midday answer vanished locally the moment it synced.
    slot: STATE_SLOTS.includes(row.slot as StateSlot) ? (row.slot as StateSlot) : 'morning',
    recordedAt: row.recorded_at,
    timezone: row.timezone ?? undefined,
    source: (row.source ?? 'manual') as DailyStateCheckIn['source'],
    durationMs: row.duration_ms ?? null,
    mood: row.mood ?? null,
    energy: row.energy ?? null,
    stress: row.stress ?? null,
    anxiety: row.anxiety ?? null,
    connection: row.connection ?? null,
    motivation: row.motivation ?? null,
    sleepQuality: row.sleep_quality ?? null,
    restedness: row.restedness ?? null,
    loneliness: row.loneliness ?? null,
    lifeSatisfaction: row.life_satisfaction ?? null,
    selfEfficacy: row.self_efficacy ?? null,
    selfTrust: row.self_trust ?? null,
    agency: row.agency ?? null,
    meaning: row.meaning ?? null,
    note: row.note ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapMoodCheckIn(row: MoodCheckInRow): MoodCheckIn {
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    timestamp: row.logged_at,
    mood: row.mood,
    // Absent only on a row read before migration 0041 landed, which by
    // definition was written on the five-point scale.
    moodScale: row.mood_scale === 10 ? 10 : 5,
    emotions: (row.emotions ?? []) as Emotion[],
    emotionLevels: parseEmotionLevels(row.emotion_levels),
    energy: row.energy ?? null,
    stress: row.stress ?? null,
    note: row.note ?? undefined,
    cause: row.cause ?? undefined,
    action: row.action ?? undefined,
  };
}

function parseEmotionLevels(raw: unknown): MoodCheckIn['emotionLevels'] | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number') out[k] = v;
  }
  return Object.keys(out).length > 0 ? (out as MoodCheckIn['emotionLevels']) : undefined;
}
