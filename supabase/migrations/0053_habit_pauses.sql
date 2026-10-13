-- ============================================================================
-- Migration 0053 — pausing a habit
--
-- A holiday used to be a fortnight of excused skips, one day at a time, and
-- the record could not tell "set aside, day by day" from "not on the schedule
-- at all". A pause is the second: from a date, until a date or until resumed,
-- the habit is not due — not on the day's list, not in any count or rate, not
-- in the streak, not reminded.
--
-- ── habits.pauses ───────────────────────────────────────────────────────────
-- [{ "from": "2026-10-20", "until": "2026-10-27", "reason": "holiday",
--    "createdAt": "2026-10-18T19:02:00.000Z" }]
-- `until` is inclusive, or null for "until I resume". `reason` is optional and
-- one of holiday, ill, break, other. Pausing everything for a holiday writes
-- the same pause to each habit, so each row stays the whole truth about its
-- habit.
--
-- Distinct from the "go easy on me" window (settings), which keeps habits due
-- and only forgives the streak, and from a skip, which is a decision about one
-- day. Analysis leaves paused days out and says how many.
--
-- Additive. Idempotent.
-- ============================================================================

alter table public.habits
  add column if not exists pauses jsonb not null default '[]'::jsonb;

comment on column public.habits.pauses is
  'Date ranges the habit is off its schedule: [{from, until|null, reason?, '
  'createdAt}]. until is inclusive; null = until resumed. reason is one of '
  'holiday, ill, break, other (migration 0053).';

notify pgrst, 'reload schema';
