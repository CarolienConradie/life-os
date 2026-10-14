-- ============================================================================
-- Migration 0059 — when a habit starts, and when a challenge ends
--
-- ── habits.start_date ───────────────────────────────────────────────────────
-- The first day the habit counts. Null means the day it was made, as before.
-- A later day lets a habit be set up now for Monday; an earlier one lets a
-- habit kept somewhere else be carried over, its past days logged from its
-- calendar. Rates, Analytics, the streak and the export all count from it.
--
-- ── habits.end_date ─────────────────────────────────────────────────────────
-- A challenge's last day ("thirty days"). After it the habit is no longer due:
-- off the day's list, out of every rate, not reminded. Null: no end.
--
-- Additive. Idempotent.
-- ============================================================================

alter table public.habits add column if not exists start_date date;
alter table public.habits add column if not exists end_date date;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'habits_end_after_start') then
    alter table public.habits
      add constraint habits_end_after_start
      check (end_date is null or start_date is null or end_date >= start_date);
  end if;
end;
$$;

comment on column public.habits.start_date is
  'First day the habit counts; null = the day it was made (migration 0059).';
comment on column public.habits.end_date is
  'A challenge''s last day; null = no end (migration 0059).';

notify pgrst, 'reload schema';
