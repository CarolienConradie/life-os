/**
 * Supabase row shapes (snake_case), mirroring `supabase/schema.sql`.
 *
 * The service layer maps these to / from the camelCase domain models in
 * `index.ts`. Keeping the boundary explicit means a schema change only ripples
 * through the mappers, never the UI.
 */

export interface ProfileRow {
  id: string;
  email: string;
  display_name: string;
  focus_areas: string[];
  preferred_routine_times: string[];
  habit_goal: number;
  wellness_priorities: string[];
  custom_affirmations: string[];
  favorite_affirmations: string[];
  vision_statement: string | null;
  /** `{ task: CustomCategory[]; habit: CustomCategory[]; routine: CustomCategory[] }` */
  custom_categories: Record<string, unknown> | null;
  onboarding_complete: boolean;
  created_at: string;
  updated_at: string;
}

export interface ValueRow {
  id: string;
  user_id: string;
  name: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface TaskRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  category: string;
  priority: string;
  recurrence: string;
  due_date: string | null;
  completed: boolean;
  completed_at: string | null;
  /** JSONB array of TaskLogEntry: [{date, status, completedAt, note?}] */
  completion_log: unknown; // jsonb
  /** JSONB subtask array; deprecated — tasks are stepless, always `[]`. */
  steps: unknown; // jsonb
  /** Optional time of day the task is due, HH:mm. */
  due_time: string | null;
  /** Per-device opt-in to a local reminder at due_date + due_time. */
  reminder_enabled: boolean | null;
  /** When recurrence = 'custom': JS weekday numbers this task repeats on. */
  recurrence_days: number[] | null;
  /** Free-form labels, separate from the single category. e.g. {errands, q3}. */
  tags: string[] | null;
  /** Optional rough time estimate in whole minutes. */
  estimate_minutes: number | null;
  /** Intended day-of-month anchor for monthly/quarterly/yearly recurrence. */
  recurrence_anchor_day: number | null;
  /** JSONB map of occurrence date → per-occurrence patch for a recurring task. */
  overrides: unknown; // jsonb
  /** Manual drag-order position; null when never hand-ordered. */
  sort_index: number | null;
  created_at: string;
  updated_at: string;
}

export interface HabitRow {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  icon: string;
  color: string;
  category: string;
  cadence: string;
  target_per_period: number;
  unit: string | null;
  completed_dates: string[];
  /** JSONB array of HabitSkip: [{date, keepStreak, note?, createdAt}] */
  skips: unknown; // jsonb
  /** JSONB array of HabitCompletion: [{date, at}] — see migration 0043. */
  completion_log: unknown; // jsonb
  schedule_days: number[] | null;
  interval_days: number | null;
  interval_start_date: string | null;
  month_day: number | null;
  nth_week: number | null;
  nth_weekday: number | null;
  linked_goal_ids: string[] | null;
  reminder_enabled: boolean;
  reminder_time: string | null;
  reminder_weekday: number | null;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface RoutineRow {
  id: string;
  user_id: string;
  name: string;
  type: string;
  days: number[] | null; // jsonb — empty = all days
  steps: unknown; // jsonb
  completed_step_ids: string[];
  skipped_step_ids: string[] | null;
  /** JSONB array of RoutineStepEvent: [{date, stepId, status, at}] — see 0043. */
  step_log: unknown; // jsonb
  /** JSONB array of RoutineStart: [{date, at, plannedTime?, insteadOfRoutineId?}] — 0045. */
  start_log: unknown; // jsonb
  /** JSONB array of RoutineSwap: [{date, withRoutineId, at}] — see 0045. */
  swap_log: unknown; // jsonb
  last_completed_on: string | null;
  skipped_on: string | null;
  skipped_dates: string[] | null;
  completed_dates: string[] | null;
  started_at: string | null;
  backup_routine_id: string | null;
  duration_minutes: number | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WellnessRow {
  id: string;
  user_id: string;
  date: string;
  mood: number;
  energy: number;
  focus: number;
  stress: number;
  sleep_quality: number;
  note: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface GoalRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  type: string;
  horizon: string;
  value_id: string | null;
  parent_goal_id: string | null;
  target_date: string | null;
  milestones: unknown; // jsonb
  linked_task_ids: string[];
  linked_habit_ids: string[];
  status: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MorningEntryRow {
  id: string;
  user_id: string;
  date: string;
  /** When the entry was written — differs from `date` on catch-up (0039). */
  recorded_at?: string | null;
  timezone?: string | null;
  gratitude_list: string[];
  affirmations_used: string[];
  custom_affirmations: string[];
  daily_intention: string;
  created_at: string;
  /** Server-stamped (0038). Optional: rows read before the migration lack it. */
  updated_at?: string | null;
}

export interface ReflectionRow {
  id: string;
  user_id: string;
  date: string;
  recorded_at?: string | null;
  timezone?: string | null;
  intention_lived: string | null;
  went_well: string;
  challenged: string;
  learned: string;
  note: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface MoodCheckInRow {
  id: string;
  user_id: string;
  /** Local calendar day (see migration 0018). */
  date: string;
  /** Absolute instant the check-in was recorded. */
  logged_at: string;
  mood: number;
  /** Scale `mood` was answered on: 5 (legacy) or 10 (see migration 0041). */
  mood_scale?: number | null;
  emotions: string[];
  /** JSONB map of emotion → intensity (1–5). */
  emotion_levels: unknown;
  /** Nullable since 0041 — see the column comment. */
  energy: number | null;
  stress: number | null;
  note: string | null;
  cause: string | null;
  action: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface RitualSkipRow {
  id: string;
  user_id: string;
  date: string;
  ritual: string;
  created_at: string;
  updated_at: string;
}

export interface DayContextRow {
  id: string;
  user_id: string;
  date: string;
  kind: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface DailyStateCheckInRow {
  id: string;
  user_id: string;
  /** Local calendar day the state refers to (see migration 0037). */
  event_date: string;
  slot: string;
  /** Instant the answer was given. */
  recorded_at: string;
  timezone: string | null;
  source: string;
  // Every measure is nullable — null means "not answered", never a default.
  mood: number | null;
  energy: number | null;
  stress: number | null;
  anxiety: number | null;
  connection: number | null;
  motivation: number | null;
  sleep_quality: number | null;
  restedness: number | null;
  loneliness: number | null;
  life_satisfaction: number | null;
  self_efficacy: number | null;
  self_trust: number | null;
  agency: number | null;
  meaning: number | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface PeriodEntryRow {
  id: string;
  user_id: string;
  start_date: string;
  end_date: string | null;
  flow: string | null;
  symptoms: string[];
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Database {
  public: {
    Tables: {
      profiles: { Row: ProfileRow; Insert: Partial<ProfileRow>; Update: Partial<ProfileRow> };
      core_values: { Row: ValueRow; Insert: Partial<ValueRow>; Update: Partial<ValueRow> };
      tasks: { Row: TaskRow; Insert: Partial<TaskRow>; Update: Partial<TaskRow> };
      habits: { Row: HabitRow; Insert: Partial<HabitRow>; Update: Partial<HabitRow> };
      routines: { Row: RoutineRow; Insert: Partial<RoutineRow>; Update: Partial<RoutineRow> };
      goals: { Row: GoalRow; Insert: Partial<GoalRow>; Update: Partial<GoalRow> };
      wellness_checkins: {
        Row: WellnessRow;
        Insert: Partial<WellnessRow>;
        Update: Partial<WellnessRow>;
      };
      morning_entries: {
        Row: MorningEntryRow;
        Insert: Partial<MorningEntryRow>;
        Update: Partial<MorningEntryRow>;
      };
      reflections: {
        Row: ReflectionRow;
        Insert: Partial<ReflectionRow>;
        Update: Partial<ReflectionRow>;
      };
      mood_check_ins: {
        Row: MoodCheckInRow;
        Insert: Partial<MoodCheckInRow>;
        Update: Partial<MoodCheckInRow>;
      };
      ritual_skips: {
        Row: RitualSkipRow;
        Insert: Partial<RitualSkipRow>;
        Update: Partial<RitualSkipRow>;
      };
      day_context: {
        Row: DayContextRow;
        Insert: Partial<DayContextRow>;
        Update: Partial<DayContextRow>;
      };
      daily_state_checkins: {
        Row: DailyStateCheckInRow;
        Insert: Partial<DailyStateCheckInRow>;
        Update: Partial<DailyStateCheckInRow>;
      };
      period_entries: {
        Row: PeriodEntryRow;
        Insert: Partial<PeriodEntryRow>;
        Update: Partial<PeriodEntryRow>;
      };
    };
  };
}
