-- ============================================================================
-- Migration 0068 — a task's reminders
--
-- ── tasks.reminders ─────────────────────────────────────────────────────────
-- [{ "kind": "before", "minutes": n }      — n minutes before its time; 0 is at
--                                            it, and a part of the day's time
--                                            is its start
--  | { "kind": "dayBefore", "at": "HH:mm" } — the day before, at a clock time
--  | { "kind": "once", "at": timestamptz }] — once: a snooze
--
-- A task had one reminder, on or off, at its exact time — none for "Morning",
-- no lead time, no "the day before", no "remind me in an hour". `reminder_enabled`
-- stays, saying whether it has one, for a client from before this.
--
-- Additive. Idempotent. A task whose reminder is just "at the time" is
-- untouched, so a client before this migration keeps syncing; one that saves
-- more needs it.
-- ============================================================================

alter table public.tasks add column if not exists reminders jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tasks_reminders_array') then
    alter table public.tasks
      add constraint tasks_reminders_array
      check (reminders is null or jsonb_typeof(reminders) = 'array');
  end if;
end;
$$;

comment on column public.tasks.reminders is
  'Its reminders: [{kind: before, minutes} | {kind: dayBefore, at} | {kind: once, at}] (migration 0068).';

notify pgrst, 'reload schema';
