-- ============================================================================
-- Migration 0030 — Routine completion history
--
--   Adds `completed_dates` (text[]) to routines so a day the routine was fully
--   handled is *logged*, not just transient day-state. `completed_step_ids`
--   resets every day; `completed_dates` accumulates one ISO date per completed
--   day so History can show "routine done" day by day.
--
--   Mirrors the habit pattern (`completed_dates`) and the routine skip history
--   (`skipped_dates`): history is a growing array, day-state is a separate
--   scalar. Safe to run on an existing database.
-- ============================================================================

alter table public.routines
  add column if not exists completed_dates text[] not null default '{}';
