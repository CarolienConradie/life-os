-- ============================================================================
-- Migration 0029 — Routine skip history
--
--   Adds `skipped_dates` (text[]) to routines so an explicit "skip for today"
--   is *logged*, not just transient day-state. `skipped_on` only records the
--   current day and is cleared by the daily reset; `skipped_dates` accumulates
--   one ISO date per skip so History can show "routine skipped" day by day.
--
--   Mirrors the habit pattern (`completed_dates`): history is a growing array,
--   day-state is a separate scalar. Safe to run on an existing database.
-- ============================================================================

alter table public.routines
  add column if not exists skipped_dates text[] not null default '{}';
