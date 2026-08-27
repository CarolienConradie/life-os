-- ============================================================================
-- Migration 0043 — when a habit was completed, and how a routine actually went
--
-- Two questions the schema cannot currently answer, both of which only ever
-- fill forward: nothing here can be reconstructed for days already past, so
-- every week without these columns is a week of data that will never exist.
--
-- 1. `habits.completed_dates` is a multiset of *dates*. It records that a habit
--    was done on the 12th, never that it was done at 06:40. So "this habit
--    usually happens in the morning" is not computable, and neither is any
--    within-day pattern involving habits.
--
-- 2. `routines.completed_step_ids` / `skipped_step_ids` reset every day and are
--    never written to history. Today's progress is known; last Tuesday's is
--    gone. So "this routine usually stops at step 4" is not computable either.
--
-- Both are stored as append-only jsonb logs on the existing row rather than as
-- new tables, mirroring `habits.skips`. That keeps them inside the row's
-- existing sync and last-write-wins path instead of introducing a second
-- entity that could disagree with the first.
--
-- ── What these columns do NOT mean ──────────────────────────────────────────
--
-- An entry missing from either log means "not recorded", never "did not
-- happen". Every completion logged before this migration has no timestamp and
-- never will. Analysis must treat an absent time as unknown and exclude it,
-- exactly as it does a null — assigning it a plausible hour would fabricate
-- the precision this whole schema exists to protect.
--
-- Idempotent.
-- ============================================================================

-- ── habits.completion_log ───────────────────────────────────────────────────
-- [{ "date": "2026-08-27", "at": "2026-08-27T06:40:12.000Z" }, ...]
-- One entry per logged completion, parallel to `completed_dates` (a date may
-- repeat for a multi-count habit). Undoing a completion removes its entry.
alter table public.habits
  add column if not exists completion_log jsonb not null default '[]'::jsonb;

comment on column public.habits.completion_log is
  'Append-only log of completion times: [{date, at}]. Parallel to completed_dates, '
  'one entry per completion. Entries exist only from migration 0043 onward — an '
  'absent entry means the time was not recorded, never that the habit was not done.';

-- ── routines.step_log ───────────────────────────────────────────────────────
-- [{ "date": "2026-08-27", "stepId": "…", "status": "completed",
--    "at": "2026-08-27T06:41:00.000Z" }, ...]
-- The history that `completed_step_ids` throws away at midnight. `status`
-- distinguishes a step done from one explicitly skipped — the same recorded-
-- decision-vs-absence distinction the ritual skips make.
alter table public.routines
  add column if not exists step_log jsonb not null default '[]'::jsonb;

comment on column public.routines.step_log is
  'Per-day log of routine step outcomes: [{date, stepId, status, at}] where status '
  'is completed or skipped. Survives the daily reset of completed_step_ids. A step '
  'absent for a day was neither completed nor explicitly skipped.';
