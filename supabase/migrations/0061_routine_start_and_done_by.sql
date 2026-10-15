-- ============================================================================
-- Migration 0061 — a routine's own time: start at, or be done by
--
-- ── routines.start_time ─────────────────────────────────────────────────────
-- 'HH:mm'. When the routine starts, set on the routine itself. Null: as before,
-- the earliest time on a step, else the routine type's default.
--
-- ── routines.done_by ────────────────────────────────────────────────────────
-- 'HH:mm'. When the routine has to be finished ("I leave at 08:00"). The start
-- is then worked out from the routine's length, and the player and Today say
-- how late a start is running against it. The app sets one of the two at most.
--
-- Additive. Idempotent. A routine that names neither column is untouched, so a
-- client before this migration keeps syncing; one that sets a time needs it.
-- ============================================================================

alter table public.routines add column if not exists start_time text;
alter table public.routines add column if not exists done_by text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'routines_start_time_hhmm') then
    alter table public.routines
      add constraint routines_start_time_hhmm
      check (start_time is null or start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'routines_done_by_hhmm') then
    alter table public.routines
      add constraint routines_done_by_hhmm
      check (done_by is null or done_by ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
  end if;
end;
$$;

comment on column public.routines.start_time is
  'When the routine starts, HH:mm; null = earliest step time, else the type default (migration 0061).';
comment on column public.routines.done_by is
  'When the routine has to be finished, HH:mm; its start is worked back from its length (migration 0061).';

notify pgrst, 'reload schema';
