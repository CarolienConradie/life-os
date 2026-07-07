-- ============================================================================
-- Migration 0013 — Additive columns from the improvements pass
--
-- Adds:
--   tasks:           due_time, reminder_enabled, recurrence_days
--   habits:          linked_goal_ids, nth_week, nth_weekday
--   routines:        skipped_on
--   medications:     quantity_remaining, refill_threshold, refill_history
--   shopping_items:  section
--
-- Cross-device sync isn't yet flipped on for shopping_lists, shopping_items,
-- medications, medication_logs, or mood_checkins — those tables are stubs the
-- app writes to when configured. Add RLS + auth policies before exposing.
--
-- Safe to run repeatedly (all `if not exists` / `add column if not exists`).
-- ============================================================================

-- Tasks: reminder + custom recurrence
alter table if exists public.tasks
  add column if not exists due_time text,
  add column if not exists reminder_enabled boolean not null default false,
  add column if not exists recurrence_days smallint[] not null default '{}';

-- Habits: goal linking + nth-weekday cadence
alter table if exists public.habits
  add column if not exists linked_goal_ids uuid[] not null default '{}',
  add column if not exists nth_week smallint,
  add column if not exists nth_weekday smallint;

-- Routines: skip-for-today marker
alter table if exists public.routines
  add column if not exists skipped_on date;

-- Medications inventory (only if the meds table exists yet)
alter table if exists public.medications
  add column if not exists quantity_remaining integer,
  add column if not exists refill_threshold integer,
  add column if not exists refill_history jsonb not null default '[]'::jsonb;

-- Shopping items: freeform sub-list / aisle tag
alter table if exists public.shopping_items
  add column if not exists section text;
