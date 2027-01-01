/**
 * Supabase row shapes (snake_case) for the tables this app reads and writes.
 *
 * The service layer maps these to / from the camelCase domain models in
 * `index.ts`. Keeping the boundary explicit means a schema change only ripples
 * through the mappers, never the UI.
 *
 * The database also holds tables from features that were removed: goals,
 * values, wellness, cycle, journal. They keep their rows and their owners can
 * still read them, but nothing here queries them, so nothing here types them.
 * See **Removed modules** in the README.
 */

import type { HealthMetrics, HealthWorkout } from './index.ts';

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
  /** `{ task: CustomCategory[]; habit: CustomCategory[]; routine: CustomCategory[] }` */
  custom_categories: Record<string, unknown> | null;
  /** Reminder preferences: migration 0058. */
  reminder_prefs?: Record<string, unknown> | null;
  /** Saved task views: migration 0070. */
  task_views?: Record<string, unknown> | null;
  onboarding_complete: boolean;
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
  /** JSONB array of TaskStep: [{id, title, doneOn?}]. */
  steps: unknown; // jsonb
  /** JSONB array of TaskMove: [{field, from, to?, at}] (0066). */
  moves?: unknown; // jsonb
  /** JSONB RecurrenceRule object (0067). */
  recurrence_rule?: unknown; // jsonb
  /** JSONB array of TaskReminder (0068). */
  reminders?: unknown; // jsonb
  /** The section of its list (0069). */
  section?: string | null;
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
  /** The day it's planned for, apart from its due date (0065). Absent before it. */
  planned_on?: string | null;
  /** Parked for later (0065). Absent before it. */
  someday?: boolean | null;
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
  /** JSONB array of HabitCompletion: [{date, at}], see migration 0043. */
  completion_log: unknown; // jsonb
  /** JSONB HabitMeasure, or null for a habit counted in taps: migration 0051.
   *  Absent on a row read from a database that predates it. */
  measure?: unknown; // jsonb
  /** JSONB array of HabitAmount: [{date, value, at}], migration 0051. */
  amount_log?: unknown; // jsonb
  /** Hand-chosen order within a part of the day: migration 0052. */
  sort_index?: number | null;
  /** JSONB array of HabitPause: [{from, until, reason?, createdAt}], 0053. */
  pauses?: unknown; // jsonb
  /** JSONB array of HabitSchedule: migration 0054. */
  schedule_log?: unknown; // jsonb
  /** 'build' | 'quit': migration 0055. */
  kind?: string | null;
  allowance?: number | null;
  /** JSONB array of HabitSlip: [{date, at}], migration 0055. */
  slip_log?: unknown; // jsonb
  /** When a running timer began: migration 0056. */
  timer_started_at?: string | null;
  /** JSONB object of day → note: migration 0057. */
  notes?: unknown; // jsonb
  /** Migration 0059. */
  start_date?: string | null;
  end_date?: string | null;
  schedule_days: number[] | null;
  interval_days: number | null;
  interval_start_date: string | null;
  month_day: number | null;
  nth_week: number | null;
  nth_weekday: number | null;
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
  days: number[] | null; // jsonb: empty = all days
  steps: unknown; // jsonb
  completed_step_ids: string[];
  skipped_step_ids: string[] | null;
  /** JSONB array of RoutineStepEvent: [{date, stepId, status, at}], see 0043. */
  step_log: unknown; // jsonb
  /** JSONB array of RoutineStart: [{date, at, plannedTime?, insteadOfRoutineId?}], 0045. */
  start_log: unknown; // jsonb
  /** JSONB array of RoutineSwap: [{date, withRoutineId, at}], see 0045. */
  swap_log: unknown; // jsonb
  last_completed_on: string | null;
  skipped_on: string | null;
  skipped_dates: string[] | null;
  completed_dates: string[] | null;
  started_at: string | null;
  backup_routine_id: string | null;
  duration_minutes: number | null;
  /** 'HH:mm', migration 0061. Absent on a database before it. */
  start_time?: string | null;
  done_by?: string | null;
  /** Migration 0062. Absent on a database before it. */
  on_demand?: boolean | null;
  /** Migration 0063, jsonb. Absent on a database before it. */
  reminder?: unknown;
  /** Migration 0064, jsonb array. Absent on a database before it. */
  skip_log?: unknown;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MorningEntryRow {
  id: string;
  user_id: string;
  date: string;
  /** When the entry was written: differs from `date` on catch-up (0039). */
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
  /** Nullable since 0041, see the column comment. */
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

/** See migration 0049. `first_open_at` null means the app was never open on
 *  that day, which is the observation rather than a missing value. */
export interface AppDayRow {
  id: string;
  user_id: string;
  date: string;
  first_open_at: string | null;
  last_open_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** See migration 0073. Written by the `health-in` function, not by the app. */
export interface HealthDayRow {
  id: string;
  user_id: string;
  date: string;
  metrics: HealthMetrics;
  workouts: HealthWorkout[];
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
  /** Migration 0050. Absent on a row read from a database that predates it. */
  duration_ms?: number | null;
  // Every measure is nullable: null means "not answered", never a default.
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
