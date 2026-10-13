-- ============================================================================
-- Migration 0054 — a habit's schedule, as it was
--
-- Every reader asked a habit's *current* schedule whether a day was due. So
-- changing a daily habit to Monday–Wednesday–Friday turned every past Tuesday
-- from a miss into a day it was never due, and the streak and the rates jumped
-- — the past rewritten by an edit made today. The habit-level version of the
-- instrument-change ledger (constants/instrumentChanges.ts).
--
-- ── habits.schedule_log ─────────────────────────────────────────────────────
-- [{ "from": "2026-06-02", "cadence": "daily", "targetPerPeriod": 1 },
--  { "from": "2026-10-13", "cadence": "specificDays", "scheduleDays": [1,3,5],
--    "targetPerPeriod": 1 }]
-- Each entry is the schedule in force from its date until the next one's. The
-- first change writes two entries — the old schedule from the habit's first
-- day, the new one from today — so a habit that has never changed carries
-- nothing. A second change on the same day replaces that day's entry.
--
-- From the latest entry on, the habit's own columns are the schedule; the log
-- answers for the days before it.
--
-- Additive. Idempotent.
-- ============================================================================

alter table public.habits
  add column if not exists schedule_log jsonb not null default '[]'::jsonb;

comment on column public.habits.schedule_log is
  'Dated schedule history: [{from, cadence, targetPerPeriod, scheduleDays?, '
  'intervalDays?, intervalStartDate?, monthDay?, nthWeek?, nthWeekday?}], each '
  'in force from `from` until the next. Empty until the schedule first changes '
  '(migration 0054).';

notify pgrst, 'reload schema';
