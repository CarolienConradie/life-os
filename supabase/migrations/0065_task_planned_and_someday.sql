-- ============================================================================
-- Migration 0065 — a task planned for a day, and Someday
--
-- ── tasks.planned_on ────────────────────────────────────────────────────────
-- The day you mean to do a task, apart from when it's due. "Today" used to be
-- "due today", so planning anything into the day meant changing its due date —
-- lying about the deadline to make the list right. A plan isn't a deadline:
-- missing it doesn't make a task overdue, and the due date stays as it was.
--
-- ── tasks.someday ───────────────────────────────────────────────────────────
-- Parked: not now, and not forgotten. Off the Today view's Anytime and off
-- every dated list, in a list of its own. A task in Someday has no due date
-- and no plan; giving it either takes it out.
--
-- Additive. Idempotent. `planned_on` is nullable and `someday` is false by
-- default, so every existing task reads as it did, and a client that never
-- names the columns (any before this one, and this one for a task that is
-- neither planned nor parked) keeps syncing.
-- ============================================================================

alter table public.tasks add column if not exists planned_on date;
alter table public.tasks add column if not exists someday boolean not null default false;

comment on column public.tasks.planned_on is
  'The day the task is planned for, apart from its due date (migration 0065).';
comment on column public.tasks.someday is
  'Parked for later: no date, no plan, off the dated lists (migration 0065).';

notify pgrst, 'reload schema';
