/**
 * Domain model for LifeOS.
 *
 * These types are the single source of truth used by stores, services and
 * screens. Database row shapes (snake_case) live in `database.ts`; mappers in
 * the service layer translate between the two so the app only ever sees these.
 */

export type ID = string;
export type ISODateString = string; // e.g. 2026-06-01
export type ISODateTimeString = string; // e.g. 2026-06-01T08:30:00.000Z

// ─────────────────────────────────────────────────────────────────────────────
// Onboarding & profile
// ─────────────────────────────────────────────────────────────────────────────

export type FocusArea =
  'health' | 'mind' | 'work' | 'relationships' | 'growth' | 'finances' | 'creativity' | 'home';

export type WellnessPriority =
  'sleep' | 'energy' | 'mood' | 'stress' | 'movement' | 'nutrition' | 'focus' | 'connection';

export type TimeOfDay = 'morning' | 'midday' | 'afternoon' | 'evening' | 'night';

/** A loose time-of-day slot (tasks & habits) — an alternative to an exact clock
 *  time. Stored in the same `dueTime` / `reminderTime` string field as the
 *  tokens below, so no schema change. */
export type DayPart = 'morning' | 'afternoon' | 'evening';

export interface UserProfile {
  id: ID; // matches auth user id
  email: string;
  displayName: string;
  focusAreas: FocusArea[];
  preferredRoutineTimes: TimeOfDay[];
  habitGoal: number; // target habits per day
  wellnessPriorities: WellnessPriority[];
  /** Persistent affirmation library (across days). */
  customAffirmations: string[];
  favoriteAffirmations: string[];
  /** One-line statement of the life the user is building toward. */
  /** User-defined categories/types. Account-scoped so a category created on one
   *  device resolves on every other one (see migration 0035). */
  customCategories: CustomCategories;
  /** Reminder preferences, kept on the account (migration 0058). The shape is
   *  `ReminderPrefs` (constants/reminders); unknown here to keep this module
   *  free of constants. */
  reminderPrefs?: Record<string, unknown> | null;
  /** Saved Tasks-tab views, kept on the account (migration 0070): the views
   *  (`SavedTaskFilter`, store/settingsStore) and when they were last changed,
   *  the newer copy winning at sign-in. */
  taskViews?: { views: Record<string, unknown>[]; updatedAt: string } | null;
  onboardingComplete: boolean;
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
}

/** A user-defined task category, habit category or routine type. */
export interface CustomCategory {
  id: ID;
  label: string;
  icon: string; // Ionicons name
  color: string;
  /**
   * Tasks' lists (item 12): an entry with a built-in's id is that built-in as
   * you've changed it — renamed, recoloured, reordered, archived. Archived:
   * off the chips, the sidebar and the form, its tasks kept.
   */
  archived?: boolean;
  /** Where it sits among the lists; absent, after the built-ins in turn. */
  order?: number;
  /** A list's sections, in order — headings its tasks can sit under. */
  sections?: string[];
}

/** The three surfaces that accept user-defined categories. */
export interface CustomCategories {
  task: CustomCategory[];
  habit: CustomCategory[];
  routine: CustomCategory[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Tasks
// ─────────────────────────────────────────────────────────────────────────────

export type TaskPriority = 'none' | 'low' | 'medium' | 'high';

export type TaskCategory =
  | 'work'
  | 'health'
  | 'personal'
  | 'learning'
  | 'social'
  | 'finance'
  | 'home'
  | 'errands'
  | (string & {});

/**
 * A task's repeat, as a rule (migration 0067): every `every` days, weeks,
 * months or years from `start`; on chosen weekdays; on a day of the month or
 * the nth weekday; counted from when it's done; ending on a date or after a
 * number of times. Matched by `ruleMatches` in `utils/schedule.ts`.
 */
export interface RecurrenceRule {
  freq: 'day' | 'week' | 'month' | 'year';
  /** The step: every 1, 2, 3… of `freq`. */
  every: number;
  /** freq 'week': the weekdays (0 = Sunday). Absent: `start`'s weekday. */
  weekdays?: number[];
  /** freq 'month' | 'year': the day of the month, clamped to a shorter month;
   *  -1 is the last day. Absent (and no `nth`): `start`'s day. */
  monthDay?: number;
  /** freq 'month' | 'year', with `weekday`: the 1st–4th, or -1 for the last. */
  nth?: number;
  weekday?: number;
  /** "Every!": the next one counted from the day it's done, not the grid. */
  fromDone?: boolean;
  /** The first occurrence — the grid's anchor. A year's month is its month. */
  start: ISODateString;
  /** The last day it may fall on. */
  until?: ISODateString;
  /** Ends once this many occurrences are logged. */
  count?: number;
}

export type TaskRecurrence =
  | 'none'
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'quarterly'
  | 'yearly'
  | 'custom';

/**
 * A checkable step of a task. A one-off's step is done once ticked; a repeat's
 * only for the occurrence it was ticked for, so the next one starts fresh — the
 * first steps lived on the series, and ticks never reset.
 */
export interface TaskStep {
  id: ID;
  title: string;
  /** The day it was ticked for: any day for a one-off, the occurrence's date
   *  for a repeat. Absent: not done. */
  doneOn?: ISODateString;
}

/**
 * One reminder for a task (migration 0068): some minutes before its time (0 is
 * at the time; a day part's time is its start), the day before at a clock time,
 * or once — a snooze.
 */
export type TaskReminder =
  | { kind: 'before'; minutes: number }
  | { kind: 'dayBefore'; at: string }
  | { kind: 'once'; at: ISODateTimeString };

/**
 * A one-off's due date or plan moved (migration 0066): from the day it had, to
 * another or to none. See `movesAfter` for what counts.
 */
export interface TaskMove {
  field: 'due' | 'planned';
  from: ISODateString;
  /** Absent: the date was taken off. */
  to?: ISODateString;
  at: ISODateTimeString;
}

export interface TaskLogEntry {
  /** The date this occurrence was due (ISO date string). */
  date: ISODateString;
  /** completed = done, skipped = excused (streak kept), missed = owned miss. */
  status: 'completed' | 'skipped' | 'missed';
  /** When the user tapped complete / skip. */
  completedAt: ISODateTimeString;
  /** Optional short reason (e.g. "Sick", "Travel"). */
  note?: string;
  /** Why it was skipped, from the closed list habits and routines share. Only
   *  ever chosen, never defaulted: absent is not the same as `other`. */
  reason?: HabitSkipReason;
}

/**
 * The fields a single occurrence of a recurring task may diverge on. Kept to
 * presentation/scheduling detail — recurrence itself is a property of the
 * series, so it can never be overridden for one date.
 */
export type TaskOverride = Partial<
  Pick<Task, 'title' | 'description' | 'dueTime' | 'estimateMinutes' | 'priority' | 'category'>
>;

export interface Task {
  id: ID;
  userId: ID;
  title: string;
  description?: string;
  category: TaskCategory;
  priority: TaskPriority;
  recurrence: TaskRecurrence;
  dueDate?: ISODateString;
  /** Optional time of day the task is due, HH:mm. Requires dueDate to be meaningful. */
  dueTime?: string;
  /** When true, schedule a local reminder at dueDate + dueTime. Kept beside
   *  `reminders` as "has one", for a client from before them (0068). */
  reminderEnabled?: boolean;
  /**
   * Its reminders (migration 0068), when there's more to say than "at the
   * time": a lead time, more than one, the day before, a snooze. Absent: the
   * one `reminderEnabled` says, at the time.
   */
  reminders?: TaskReminder[];
  /** When recurrence === 'custom': JS weekday numbers this task repeats on. */
  recurrenceDays?: number[];
  /**
   * For monthly / quarterly / yearly recurrence: the *intended* day-of-month
   * (1–31), captured from the due date the user picked. Roll-forward clamps to
   * this rather than to the previous (possibly clamped) due date, so a "31st of
   * every month" task recovers to the 31st after a short month instead of
   * permanently drifting to the 28th.
   */
  recurrenceAnchorDay?: number;
  /**
   * The repeat as a rule (0067), when it's more than a preset can say — or
   * saved from the form since rules existed. `recurrence` keeps the nearest
   * preset, so a client from before still reads something sensible.
   */
  recurrenceRule?: RecurrenceRule;
  completed: boolean;
  completedAt?: ISODateTimeString | null;
  /** Log of past occurrences for recurring tasks — completed, skipped, or missed. */
  completionLog?: TaskLogEntry[];
  /**
   * Per-occurrence edits for a recurring task, keyed by the occurrence's
   * scheduled date.
   *
   * A recurring task is one record, so editing it used to change every
   * occurrence — there was no way to say "just move *today's* gym session an
   * hour later". Rather than splitting the series into detached copies (which
   * would orphan the completion log and break streaks), an occurrence carries a
   * thin patch applied on read. Absent key = the occurrence matches the series.
   */
  overrides?: Record<ISODateString, TaskOverride>;
  /**
   * Free-form labels for cross-cutting organisation, separate from the single
   * `category` (e.g. `['errands', 'q3']`). Undefined/empty means untagged.
   */
  tags?: string[];
  /** Optional rough time estimate in whole minutes. Undefined = unestimated. */
  estimateMinutes?: number;
  /** Its steps, in order (the `steps` JSONB column). Undefined: none. */
  steps?: TaskStep[];
  /** The section of its list it sits under, by name (0069). Undefined: none. */
  section?: string;
  /** Each move of its due date or plan, oldest first (0066). Undefined: never moved. */
  moves?: TaskMove[];
  /**
   * The day you mean to do it, apart from when it's due (migration 0065). A
   * plan isn't a deadline: a day planned and passed doesn't make the task
   * overdue. One-offs only — a repeat is on its own days already.
   */
  plannedOn?: ISODateString;
  /** Parked for later (migration 0065): no due date, no plan, off the dated
   *  lists. Planning it, or giving it a date, takes it out. */
  someday?: boolean;
  /**
   * Manual ordering position within a list. Lower sorts first. `undefined` means
   * the task has never been hand-ordered and falls back to the natural
   * (due date → priority) sort behind any explicitly-ordered tasks.
   */
  sortIndex?: number;
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
}

// ─────────────────────────────────────────────────────────────────────────────
// Habits
// ─────────────────────────────────────────────────────────────────────────────

/**
 * How a habit is scheduled. Two kinds:
 *
 *   • day by day — `daily`, `specificDays`, `interval`, `monthly`,
 *     `nthWeekday`: each due day owes `targetPerPeriod`;
 *   • across a span — `weekly` (a Mon–Sun week), `perMonth` (a calendar
 *     month), `perDays` (back-to-back stretches of `intervalDays` days from
 *     `intervalStartDate`): the span owes `targetPerPeriod`, on any of its days.
 *     `isSpanCadence` tells them apart.
 */
export type HabitCadence =
  | 'daily'
  | 'weekly'
  | 'specificDays'
  | 'interval'
  | 'monthly'
  | 'nthWeekday'
  | 'perMonth'
  | 'perDays';

export type HabitCategory =
  | 'health'
  | 'focus'
  | 'learning'
  | 'movement'
  | 'wellness'
  | 'creativity'
  | 'social'
  | (string & {});

/**
 * Why a habit was skipped, from a small closed list (migration 0050).
 *
 * Closed rather than free text because the free-text note could never be
 * counted, and "forgot" against "chose not to" is the most informative
 * distinction in the whole skip record. `other` keeps the tail honest, and the
 * note still carries the detail.
 */
export type HabitSkipReason =
  'ill' | 'travelling' | 'no_time' | 'chose_not_to' | 'forgot' | 'other';

export interface HabitSkip {
  date: ISODateString;
  /** true = excused skip (streak flows through); false = owned miss (streak breaks). */
  keepStreak: boolean;
  /** Optional short reason. */
  note?: string;
  /**
   * Optional, and absent on every skip recorded before it existed — which is
   * not the same as `other`. A reason nobody was asked for is not a reason.
   */
  reason?: HabitSkipReason;
  createdAt: ISODateTimeString;
}

/**
 * One logged habit completion, with the time it was tapped.
 *
 * Parallel to `Habit.completedDates` — one entry per completion, so a date may
 * repeat for a multi-count habit. Entries only exist from the day this shipped
 * (migration 0043): a completion with no entry has an *unknown* time, which is
 * not the same as a completion at midnight and must never be treated as one.
 */
export interface HabitCompletion {
  date: ISODateString;
  /** When complete was tapped. */
  at: ISODateTimeString;
  /** Set when a routine step logged it (habit stacking) — so the habit can say
   *  where it was done, and un-ticking the step takes back exactly this. */
  via?: RoutineStepRef;
}

/** One step of one routine — where a habit-stacked log came from. */
export interface RoutineStepRef {
  routineId: ID;
  stepId: ID;
}

/**
 * What a measured habit aims for on a due day (migration 0051): "2,000 ml",
 * "20 pages", "30 minutes". At least, never at most — an at-most target would
 * read a day with nothing recorded as a success.
 */
export interface HabitMeasure {
  kind: 'amount' | 'minutes';
  /** The day's target, in `unit`. */
  target: number;
  /** "ml", "pages", "km"; always "min" for minutes. */
  unit: string;
}

/** One amount logged toward a measured habit. A day's total is the sum. */
export interface HabitAmount {
  date: ISODateString;
  value: number;
  /** When it was logged; null when back-dated to an earlier day — done, with
   *  no claim about when. */
  at: ISODateTimeString | null;
  /** Set when a routine step logged it. See `HabitCompletion.via`. */
  via?: RoutineStepRef;
}

/** Why a habit was paused. Optional; closed, like skip reasons. */
export type HabitPauseReason = 'holiday' | 'ill' | 'break' | 'other';

/**
 * A stretch a habit is off its schedule (migration 0053): not due, not counted,
 * not reminded. Distinct from a skip, which is a decision about one day.
 */
export interface HabitPause {
  from: ISODateString;
  /** Inclusive last day; null until resumed. */
  until: ISODateString | null;
  reason?: HabitPauseReason;
  createdAt: ISODateTimeString;
}

/**
 * A habit's schedule from one day until the next entry's (migration 0054):
 * what made a past day due, so editing the schedule today never rewrites how
 * last month reads.
 */
export interface HabitSchedule {
  from: ISODateString;
  cadence: HabitCadence;
  targetPerPeriod: number;
  scheduleDays?: number[];
  intervalDays?: number;
  intervalStartDate?: ISODateString;
  monthDay?: number;
  nthWeek?: number;
  nthWeekday?: number;
}

/** One slip logged against a quit habit. `at` is null when logged for an
 *  earlier day. */
export interface HabitSlip {
  date: ISODateString;
  at: ISODateTimeString | null;
}

export interface Habit {
  id: ID;
  userId: ID;
  name: string;
  description?: string;
  icon: string; // Ionicons name
  color: string; // hex accent
  category: HabitCategory;
  cadence: HabitCadence;
  targetPerPeriod: number; // completions per period: e.g. 1/day, 3/week
  /**
   * Optional unit for a multi-count habit, e.g. 'min', 'glasses', 'pages',
   * 'reps'. Purely a display label — progress is still counted in whole
   * completions toward `targetPerPeriod`. Undefined reads as plain "times".
   */
  unit?: string;
  /**
   * Completion history as a multiset of ISO dates — one entry per logged
   * completion. A date may repeat when `targetPerPeriod > 1`, which is how
   * progress and streaks are derived. (For the common 1×/day habit this is just
   * the set of days completed.)
   */
  completedDates: ISODateString[];
  /**
   * Days the user explicitly skipped, with a mode:
   *   - `keepStreak: true` → excused skip (sick, travel, rest day). The streak
   *     flows through the day as if the day didn't exist.
   *   - `keepStreak: false` → owned miss. Streak breaks on this day.
   * A date appears at most once in `skips`; the last-write wins.
   */
  skips?: HabitSkip[];
  /**
   * Completion times, parallel to `completedDates`. Undoing a completion drops
   * its entry. Shorter than `completedDates` for any habit that predates
   * migration 0043 — the difference is unrecorded time, not missing
   * completions.
   */
  completionLog?: HabitCompletion[];
  /**
   * Set for a habit measured in an amount rather than counted in taps. Its
   * `targetPerPeriod` is 1 and `completedDates` holds a day once that day's
   * amounts reach `measure.target`, so streaks and rates count days met.
   */
  measure?: HabitMeasure;
  /** The amounts behind a measured habit's days. See `HabitAmount`. */
  amountLog?: HabitAmount[];
  /**
   * Hand-chosen position within its part of the day (migration 0052). Lower
   * sorts first; undefined means never placed and falls back to time, then
   * name, behind any habit that has been.
   */
  sortIndex?: number;
  /** Stretches the habit is paused. See `HabitPause`. */
  pauses?: HabitPause[];
  /** The schedules it had before, dated. See `HabitSchedule`. */
  scheduleLog?: HabitSchedule[];
  /**
   * 'quit' for a habit being broken (migration 0055); undefined or 'build'
   * for one being built. A quit habit logs slips, never completions, and
   * stays out of everything built on "done is good, silence is a miss".
   */
  kind?: 'build' | 'quit';
  /** Quit habits: how many a day are fine. Undefined or 0 = none. */
  allowance?: number;
  /** Quit habits: the slips logged. See `HabitSlip`. */
  slipLog?: HabitSlip[];
  /**
   * Minutes habits: when a running timer began (migration 0056); absent when
   * none is running. Stopping it logs the minutes as an amount. See
   * `habitTimer.ts`.
   */
  timerStartedAt?: ISODateTimeString;
  /**
   * A note on a day, keyed by that day (migration 0057): one each, at most
   * `NOTE_MAX` characters. Free text, so never in the research export.
   */
  notes?: Record<ISODateString, string>;
  /** The first day the habit counts (migration 0059); absent = the day it was
   *  made. See `habitLife.ts`. */
  startDate?: ISODateString;
  /** A challenge's last day; absent = no end. */
  endDate?: ISODateString;
  /** When `cadence === 'specificDays'`: JS day numbers (0=Sun … 6=Sat). */
  scheduleDays?: number[];
  /** When `cadence === 'interval'`: repeat every N days. When `perDays`: the
   *  length of each stretch. Same grid of N-day steps either way. */
  intervalDays?: number;
  /** Anchor date for `interval` and `perDays`: where the steps start. */
  intervalStartDate?: ISODateString;
  /** When `cadence === 'monthly'`: day-of-month (1-31). */
  monthDay?: number;
  /** When `cadence === 'nthWeekday'`: 1=first, 2=second, 3=third, 4=fourth, -1=last occurrence in the month. */
  nthWeek?: number;
  /** When `cadence === 'nthWeekday'`: JS weekday number (0=Sun … 6=Sat). */
  nthWeekday?: number;
  // Reminders
  reminderEnabled: boolean;
  reminderTime?: string; // 'HH:mm', 24h
  reminderWeekday?: number; // JS day 0=Sun..6=Sat, for weekly cadence
  archived: boolean;
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
}

// ─────────────────────────────────────────────────────────────────────────────
// Routines
// ─────────────────────────────────────────────────────────────────────────────

/** The four built-in routine contexts. Users can also define their own —
 *  those are stored in Settings as `customRoutineTypes` and mixed in as
 *  additional string values, so the effective set is
 *  `RoutineType | string`. Consumers should tolerate unknown ids. */
export type RoutineType = 'morning' | 'workday' | 'evening' | 'weekend' | (string & {});

export interface RoutineStep {
  id: ID;
  title: string;
  timeBlock?: string; // assigned time, 'HH:mm' (24h)
  durationMinutes?: number;
  /** Marked as a core step, kept in "essentials only" (Lite) mode on a rough day. */
  essential?: boolean;
  /**
   * The habit this step counts toward (habit stacking): ticking the step logs
   * the habit for the day, un-ticking takes that log back, skipping leaves the
   * habit alone. `amount` is what one tick is worth for a habit measured in an
   * amount ("1 glass = 250 ml"); a habit in minutes counts the step's length
   * unless `amount` says otherwise. Steps are JSONB, so no column.
   */
  habit?: { id: ID; amount?: number };
  /** A line of detail, shown under the step in the player (≤ 280 characters). */
  note?: string;
  /** A link opened from the step — a playlist, a guided meditation. http(s) only. */
  url?: string;
  /** Shown and can be done, but never asked for: a run finishes without it. */
  optional?: boolean;
  /** Its own days, 0 = Sunday … 6 = Saturday; absent or empty is every day the
   *  routine runs. On other days it is not there. */
  days?: number[];
  /** Shown before its title. */
  emoji?: string;
}

/**
 * One step outcome on one day — the history that `completedStepIds` throws
 * away at midnight.
 *
 * Recorded from migration 0043 onward. A step with no entry for a day was
 * neither completed nor explicitly skipped; that is an absence, not a miss.
 */
export interface RoutineStepEvent {
  date: ISODateString;
  stepId: ID;
  /** Completed, or explicitly skipped — a recorded decision, not an absence. */
  status: 'completed' | 'skipped';
  at: ISODateTimeString;
}

/**
 * One day a routine was started, and when — the history `startedAt` throws away
 * at midnight.
 *
 * `plannedTime` is captured *at the time of the run*, not derived later: a
 * routine's step times and type can be edited afterwards, and re-deriving the
 * plan from today's shape would silently rewrite what last month's mornings
 * were measured against.
 *
 * Recorded from migration 0045 onward. A day with no entry was not started, or
 * predates the log — the two are told apart by the date, never guessed.
 */
export interface RoutineStart {
  date: ISODateString;
  /** When the run began. */
  at: ISODateTimeString;
  /** The clock time the day's plan called for, 'HH:mm'. Absent when the routine
   *  had no planned time at all. */
  plannedTime?: string;
  /** Set when this run stood in for another routine — see `RoutineSwap`. */
  insteadOfRoutineId?: ID;
  /**
   * When the run was ended early on purpose ("Stop here"). The steps left are
   * undecided — an absence, not a skip — and the routine stops asking for the
   * rest of the day. Held on the day's start entry because a stop only exists
   * for a run that began; JSONB, so no column.
   */
  stoppedAt?: ISODateTimeString;
  /**
   * The run's clock (the timed player): stretches it was paused, so a step's
   * time and the run's length leave them out, and minutes added to a step with
   * +1 / +5, by step id. On the day's start entry so a pause on the phone is a
   * pause on the laptop, and a reload loses nothing. JSONB.
   */
  pauses?: { from: ISODateTimeString; to?: ISODateTimeString }[];
  extendMs?: Record<ID, number>;
  /**
   * The start was not pressed but taken from the first tick — which is the end
   * of step 1, not its beginning. Step 1 then has no time of its own.
   */
  inferred?: boolean;
}

/**
 * One day this routine was stood down in favour of a different one.
 *
 * Distinct from a plain skip on purpose. "I did the 10-minute reset instead" is
 * a substitution — the slot in the day was used, by something else — and
 * filing it as a skip would make the day read as emptier than it was and lose
 * the only record of what actually happened in that slot.
 *
 * Held on the routine that was *replaced*, so there is one writer per swap. The
 * substitute's side is its own `startLog` entry, written at the same moment.
 */
export interface RoutineSwap {
  date: ISODateString;
  /** The routine that ran in this one's place. */
  withRoutineId: ID;
  at: ISODateTimeString;
}

/** A routine's own reminder settings — see `utils/routineReminder.ts`. */
export interface RoutineReminder {
  /** Off silences this routine alone; the account switch still covers all. */
  enabled: boolean;
  /** Minutes before its start; 0 is at the start. */
  leadMinutes: number;
  /** A nudge this many minutes after the start, if it hasn't been started. */
  followUpMinutes?: number;
}

/** Why a routine was skipped on a day (migration 0064) — the habits' closed
 *  list, and an optional note. Only for a day it was skipped. */
export interface RoutineSkipNote {
  date: ISODateString;
  reason?: HabitSkipReason;
  note?: string;
}

export interface Routine {
  id: ID;
  userId: ID;
  name: string;
  type: RoutineType;
  /** JS weekday numbers (0=Sun … 6=Sat). Empty = applies every day. */
  days: number[];
  steps: RoutineStep[];
  /** Step ids completed today, reset daily. */
  completedStepIds: ID[];
  /** Step ids explicitly skipped today, reset daily. A step is either completed
   *  or skipped, never both — skipping counts as "handled" for progress. */
  skippedStepIds?: ID[];
  lastCompletedOn?: ISODateString;
  /** Set to today's date when user explicitly skips the routine. Reset daily. */
  skippedOn?: ISODateString;
  /** History of explicit whole-routine skips (one ISO date per skip) — keeps a
   *  day-by-day log for History even after `skippedOn` resets. */
  skippedDates?: ISODateString[];
  /** History of whole-routine completions (one ISO date per day the routine was
   *  fully handled) — keeps a day-by-day log for History even after the daily
   *  reset clears `completedStepIds`. A date appears at most once. */
  completedDates?: ISODateString[];
  /**
   * Per-day step outcomes, kept across the daily reset. One entry per step per
   * day; re-deciding a step replaces its entry rather than appending a second.
   */
  stepLog?: RoutineStepEvent[];
  /** ISO timestamp of when today's run was started; reset daily. Editable —
   *  "started at 6am" or corrected to 7 when life happens. */
  startedAt?: ISODateTimeString;
  /** Per-day start times, kept across the daily reset. One entry per day;
   *  correcting a start time replaces that day's entry rather than adding one. */
  startLog?: RoutineStart[];
  /** Days this routine was replaced by another. One entry per day. */
  swapLog?: RoutineSwap[];
  /** Optional linked "Plan B" routine to run instead on a rough day. */
  backupRoutineId?: ID;
  /** Whole-routine duration in minutes (user-set). When undefined, callers fall
   *  back to the sum of step durations. */
  durationMinutes?: number;
  /**
   * The routine's own time, 'HH:mm' — one of the two at most (migration 0061).
   * `startTime`: when it starts. `doneBy`: when it has to be finished, the
   * start worked back from its length. Neither: the earliest step time, else
   * the type's default. See `routinePlan`.
   */
  startTime?: string;
  doneBy?: string;
  /**
   * No day of its own (migration 0062): it runs when chosen, or standing in
   * for another, and is never due — so never on today's list, never reminded,
   * never missed. `days` is ignored while it is set; an empty `days` already
   * means every day, which is why this is its own field.
   */
  onDemand?: boolean;
  /** Its own reminder (migration 0063). Absent: on, at the start, no nudge. */
  reminder?: RoutineReminder;
  /** Why it was skipped, on the days that say (migration 0064). */
  skipLog?: RoutineSkipNote[];
  active: boolean;
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
}

// ─────────────────────────────────────────────────────────────────────────────
// Morning Mindset
// ─────────────────────────────────────────────────────────────────────────────

export interface MorningEntry {
  id: ID;
  userId: ID;
  /** The local calendar day this entry is **about**. */
  date: ISODateString;
  /** When it was written — differs from `date` on a catch-up entry (0039). */
  recordedAt?: ISODateTimeString;
  /** IANA zone it was written in, when the platform reports one. */
  timezone?: string;
  mood?: number; // 1–5 (emoji scale)
  energy?: number; // 1–10
  sleepQuality?: number; // 1–10
  excitement?: number; // 1–10
  morningNote?: string;
  gratitudeList: string[];
  affirmationsUsed: string[];
  customAffirmations: string[];
  dailyIntention: string;
  todayFocus?: string;
  createdAt: ISODateTimeString;
  /** Server-stamped on every write (0038). Absent on rows cached before that
   *  migration, which is why every consumer treats it as optional. */
  updatedAt?: ISODateTimeString;
}

// ─────────────────────────────────────────────────────────────────────────────
// Reflections
// ─────────────────────────────────────────────────────────────────────────────

/** Self-assessment of whether the day matched the morning intention. */
export type IntentionLived = 'yes' | 'partly' | 'no';

export interface Reflection {
  id: ID;
  userId: ID;
  /** The local calendar day this reflection is **about**. */
  date: ISODateString;
  /** When it was written — differs from `date` on a catch-up entry (0039). */
  recordedAt?: ISODateTimeString;
  timezone?: string;
  mood?: number; // 1–5 (emoji scale)
  energy?: number; // 1–10
  /** Morning review: did you live according to today's intention? */
  intentionLived?: IntentionLived | null;
  // Evening reflection
  wentWell: string;
  challenged: string;
  learned: string;
  gratitude?: string[];
  tomorrowNotes?: string;
  note?: string;
  createdAt: ISODateTimeString;
  /** Server-stamped on every write (0038). */
  updatedAt?: ISODateTimeString;
}

// ─────────────────────────────────────────────────────────────────────────────
// Daily state check-ins (the research instrument)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Which prompted moment a state measurement was taken in.
 *
 * `midday` was added last. The middle of the day is the part neither bookend
 * can see, and it used to be recorded — when it was recorded at all — through a
 * separate mood check-in that asked its own questions and wrote to its own
 * table. Three prompts that all say "check in" have to mean the same thing, so
 * midday is a slot here like the other two.
 */
export type StateSlot = 'morning' | 'midday' | 'evening';

/**
 * Where a value came from. Only `manual` is a live self-report; the rest mark
 * data that was moved or inferred and must never be analysed as a fresh answer.
 */
export type StateSource = 'manual' | 'migrated_local' | 'legacy_wellness' | 'import';

/** Every measure this entity can hold, across both slots. All 1–10. */
export type StateMeasure =
  // shared
  | 'mood'
  | 'energy'
  | 'stress'
  | 'anxiety'
  | 'connection'
  // morning
  | 'motivation'
  | 'sleepQuality'
  | 'restedness'
  // evening
  | 'loneliness'
  | 'lifeSatisfaction'
  | 'selfEfficacy'
  | 'selfTrust'
  | 'agency'
  | 'meaning';

/**
 * A self-reported psychological STATE, measured once per slot per day.
 *
 * Deliberately distinct from the PRACTICE (gratitude, affirmations), the
 * INTENTION and the REFLECTION that share the same rituals — those live in
 * `morning_entries` and `reflections` and answer different questions.
 *
 * **Every measure is `number | null`, never optional-undefined.** `null` is a
 * value here: it means the question was shown and not answered. Nothing is ever
 * defaulted to a mid-scale number — an unanswered item that reads as a 6 is
 * indistinguishable from a reported 6, which is how imputed values got into the
 * historical `wellness_checkins` rows.
 *
 * Never combine these into a single score. They are separate constructs that
 * happen to share a scale.
 */
export interface DailyStateCheckIn {
  id: ID;
  userId: ID;
  /** The **local** calendar day the state refers to. */
  eventDate: ISODateString;
  slot: StateSlot;
  /** The instant the answer was given — diverges from `eventDate` on any
   *  retrospective entry, which is exactly what we need to be able to detect. */
  recordedAt: ISODateTimeString;
  /** IANA zone the answer was given in, when the platform can report it. */
  timezone?: string;
  source: StateSource;
  /**
   * Milliseconds the check-in screen was open and in the foreground before it
   * was saved (migration 0050). Null is the normal case, not an error: an entry
   * that predates it, one interrupted by the app going to the background — where
   * elapsed time stops being time spent — or an edit of an earlier answer,
   * which keeps the duration of the answer it edits.
   */
  durationMs?: number | null;

  // shared
  mood: number | null;
  energy: number | null;
  stress: number | null;
  anxiety: number | null;
  connection: number | null;
  // morning
  motivation: number | null;
  sleepQuality: number | null;
  restedness: number | null;
  // evening
  loneliness: number | null;
  lifeSatisfaction: number | null;
  selfEfficacy: number | null;
  selfTrust: number | null;
  agency: number | null;
  meaning: number | null;

  note?: string;
  createdAt: ISODateTimeString;
  updatedAt: ISODateTimeString;
}

// ─────────────────────────────────────────────────────────────────────────────
// Ritual skips + day context (the missingness and context layers)
// ─────────────────────────────────────────────────────────────────────────────

/** Which ritual a skip applies to. */
export type SkippableRitual = 'morning' | 'midday' | 'evening';

/**
 * A recorded decision not to do a ritual on a given day.
 *
 * The point of storing this at all is that "no entry" is ambiguous — declined
 * and never-opened are different observations, and the days a reflection gets
 * skipped are not a random sample of days.
 */
export interface RitualSkip {
  id: ID;
  userId: ID;
  date: ISODateString;
  ritual: SkippableRitual;
  createdAt: ISODateTimeString;
  updatedAt?: ISODateTimeString;
}

/**
 * What the app knows about one date apart from its content (migration 0049).
 *
 * Every adherence rate in the app rests on the assumption that a day with
 * nothing recorded is a day the thing did not happen. This is the row that
 * makes the assumption checkable: `firstOpenAt` says the app was there, and
 * `closedAt` says the person looked at the day and recorded that there was
 * nothing more to log. Absent, present and silent, and present and accounted
 * for are three different readings of what used to be one blank.
 */
export interface AppDay {
  date: ISODateString;
  /** Earliest foreground that day, across devices. Absent = never opened. */
  firstOpenAt?: ISODateTimeString;
  lastOpenAt?: ISODateTimeString;
  /** When the person recorded "nothing more to log for this day". */
  closedAt?: ISODateTimeString;
}

/**
 * One thing the app saw itself used for (migration 0071): a screen in view and
 * for how long, or a named control tapped. Never content — `name` is an id from
 * the app's own code, not anything on the screen or typed into it.
 */
export interface UiEvent {
  id: ID;
  userId: ID;
  /** When the screen came into view, or when the tap happened. */
  occurredAt: ISODateTimeString;
  kind: 'screen_view' | 'tap';
  name: string;
  /** Time on screen, for a screen view. */
  durationMs?: number;
  /** 'ios', 'android', 'web-touch' or 'web-desktop'. */
  device: string;
}

/** The small closed set of contextual markers. `other` carries the long tail. */
export type DayContextKind =
  'illness' | 'travel' | 'deadline' | 'social' | 'conflict' | 'holiday' | 'good_event' | 'other';

/**
 * A contextual marker for a day — the thing that explains an outlier.
 *
 * Several per day are legitimate (ill *and* travelling), so this is not keyed
 * one-per-day. Deliberately minimal: one row, one day, one tag, an optional
 * note. Not an event system.
 */
export interface DayContext {
  id: ID;
  userId: ID;
  date: ISODateString;
  kind: DayContextKind;
  note?: string;
  createdAt: ISODateTimeString;
  updatedAt?: ISODateTimeString;
}

// ─────────────────────────────────────────────────────────────────────────────
// Quick mood check-ins (multiple per day)
// ─────────────────────────────────────────────────────────────────────────────

export type Emotion =
  | 'happy'
  | 'calm'
  | 'grateful'
  | 'hopeful'
  | 'energised'
  | 'focused'
  | 'anxious'
  | 'frustrated'
  | 'sad'
  | 'tired'
  | 'overwhelmed'
  | 'restless';

export interface MoodCheckIn {
  id: ID;
  userId: ID;
  timestamp: ISODateTimeString;
  /**
   * The **local** calendar day this check-in belongs to (YYYY-MM-DD).
   *
   * `timestamp` is UTC, so deriving the day from it misfiles check-ins made
   * either side of local midnight — a 20:00 check-in in UTC-5 lands on
   * *tomorrow*, a 00:30 check-in in UTC+2 vanishes from *today*. Storing the
   * local day explicitly is the same pattern `morning_entries` and
   * `reflections` already use.
   */
  date: ISODateString;
  /**
   * How you felt, on `moodScale`.
   *
   * Read it with `moodScale`, never alone: a `4` is "good" on the old
   * five-point scale and "below middle" on the ten-point one.
   */
  mood: number;
  /**
   * The scale `mood` was answered on — 5 for check-ins predating migration
   * 0041, 10 for everything since, matching the morning and evening rituals.
   */
  moodScale: 5 | 10;
  emotions: Emotion[];
  /** Per-emotion intensity 1–5, keyed by emotion, e.g. { anxious: 4 }. */
  emotionLevels?: Partial<Record<Emotion, number>>;
  /** 1–10. Null when not asked. Rows with `moodScale: 5` predate the question
   *  and hold a hardcoded 5 — treat those as unanswered. */
  energy: number | null;
  /** 1–10. Null when not asked — see `energy`. */
  stress: number | null;
  note?: string;
  cause?: string;
  /** @deprecated The "what will you do" step was removed; kept for old rows. */
  action?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Derived / view models
// ─────────────────────────────────────────────────────────────────────────────

export interface DailyOverview {
  date: ISODateString;
  tasksDue: number;
  tasksCompleted: number;
  habitsTarget: number;
  habitsCompleted: number;
  routinesActive: number;
  routinesCompleted: number;
  reflectionLoggedToday: boolean;
}
