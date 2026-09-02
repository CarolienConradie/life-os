-- ============================================================================
-- Migration 0045 — when a routine started, and what ran instead of it
--
-- Two more questions the schema cannot answer, both forward-filling only:
-- nothing here is reconstructable for days already past, so every week without
-- these columns is a week of data that will never exist. Same argument as 0043,
-- and the same storage shape — jsonb on the existing row, inside the row's
-- last-write-wins sync path, rather than a second entity that could disagree
-- with the first.
--
-- 1. `routines.started_at` holds *today's* start and is cleared by the daily
--    reset. So "this routine is planned for 07:00 and usually begins at 07:40"
--    is not computable, and neither is any on-time question at all.
--
-- 2. Substitution had no record whatsoever. Picking "run the short one instead"
--    opened the other routine's player and left the day's plan untouched: the
--    original still sat in the schedule as though it were waiting, the
--    substitute never appeared in the day at all, and by the next morning
--    nothing anywhere said the swap had happened.
--
-- ── What these columns do NOT mean ──────────────────────────────────────────
--
-- An absent entry means "not recorded", never "did not happen". No start time
-- exists for any run before this migration and none ever will; analysis must
-- exclude an absent time rather than place it at a plausible hour. A swap is
-- recorded only because the user said "instead of" — two routines that merely
-- ran on the same morning are not a substitution and are never inferred as one.
--
-- Idempotent.
-- ============================================================================

-- ── routines.start_log ──────────────────────────────────────────────────────
-- [{ "date": "2026-09-02", "at": "2026-09-02T07:41:00.000Z",
--    "plannedTime": "07:00", "insteadOfRoutineId": "…" }, ...]
-- One entry per day the routine began. `plannedTime` is captured at the moment
-- of the run rather than derived later: step times and routine type are
-- editable, and re-deriving the plan from today's shape would silently rewrite
-- what last month's mornings were measured against.
alter table public.routines
  add column if not exists start_log jsonb not null default '[]'::jsonb;

comment on column public.routines.start_log is
  'Per-day record of when the routine actually started: [{date, at, plannedTime?, '
  'insteadOfRoutineId?}]. One entry per day — correcting a start time replaces that '
  'day''s entry. Survives the daily reset of started_at. A day with no entry was not '
  'started, or predates this column.';

-- ── routines.swap_log ───────────────────────────────────────────────────────
-- [{ "date": "2026-09-02", "withRoutineId": "…", "at": "…" }, ...]
-- Held on the routine that was *replaced*, so a swap has exactly one writer.
-- The substitute's side of the same event is the `insteadOfRoutineId` on its own
-- start_log entry, written in the same update.
alter table public.routines
  add column if not exists swap_log jsonb not null default '[]'::jsonb;

comment on column public.routines.swap_log is
  'Days this routine was stood down for a different one: [{date, withRoutineId, at}]. '
  'A substitution, not a skip — the slot was used, by something else. Stored on the '
  'replaced routine only; the substitute records the same event as insteadOfRoutineId '
  'in its start_log.';
