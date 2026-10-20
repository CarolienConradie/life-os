-- ============================================================================
-- Migration 0066 — every time a task's day was moved
--
-- ── tasks.moves ─────────────────────────────────────────────────────────────
-- [{ "field": "due" | "planned", "from": "YYYY-MM-DD", "to"?: "YYYY-MM-DD",
--    "at": timestamptz }]
--
-- A one-off's due date or plan moved from one day to another, or taken off:
-- a reschedule, a batch reschedule, a date changed in the form, a drag onto
-- another day. A first date isn't a move, nor is parking it in Someday, and a
-- repeat rolling forward is its schedule, not a move. A task rescheduled four
-- times used to look exactly like one that was never moved — so it couldn't be
-- asked about, and its lateness measured from the last date it was given.
--
-- Additive. Idempotent. A task never moved is untouched, so a client before
-- this migration keeps syncing; one that records a move needs it.
-- ============================================================================

alter table public.tasks add column if not exists moves jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tasks_moves_array') then
    alter table public.tasks
      add constraint tasks_moves_array
      check (moves is null or jsonb_typeof(moves) = 'array');
  end if;
end;
$$;

comment on column public.tasks.moves is
  'Each move of a one-off''s due date or plan: [{field, from, to?, at}] (migration 0066).';

notify pgrst, 'reload schema';
