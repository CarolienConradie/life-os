-- ============================================================================
-- Migration 0064 — why a routine was skipped
--
-- ── routines.skip_log ───────────────────────────────────────────────────────
-- [{ "date": "YYYY-MM-DD", "reason"?: "ill" | "travelling" | "no_time" |
--    "forgot" | "chose_not_to" | "other", "note"?: text }]
--
-- Beside `skipped_dates`, which says a day was skipped: this says why, when the
-- person chose to say — the closed list habits have (0050), and a note. A day
-- with no entry was skipped without a reason given, which is not "other".
--
-- Additive. Idempotent. A routine that names no reason is untouched, so a
-- client before this migration keeps syncing; one that records a reason needs it.
-- ============================================================================

alter table public.routines add column if not exists skip_log jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'routines_skip_log_array') then
    alter table public.routines
      add constraint routines_skip_log_array
      check (skip_log is null or jsonb_typeof(skip_log) = 'array');
  end if;
end;
$$;

comment on column public.routines.skip_log is
  'Why it was skipped: [{date, reason?, note?}], reason from the habits'' closed list (migration 0064).';

notify pgrst, 'reload schema';
