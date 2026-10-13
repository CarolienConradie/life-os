-- ============================================================================
-- Migration 0051 — habits you measure, not just tick
--
-- "Read 30 min" used to mean thirty taps on a ring: the unit was a label and
-- the only thing a habit could count was taps. This lets a habit carry a target
-- amount — 2,000 ml, 20 pages, 30 minutes — and log what was actually done,
-- in whatever amounts it was done in.
--
-- ── habits.measure ──────────────────────────────────────────────────────────
-- { "kind": "amount" | "minutes", "target": 2000, "unit": "ml" }
-- Null for every habit that counts taps, which is every habit before this.
-- At least, never at most: an "under 2 coffees" target would make a day with
-- nothing recorded a success, and silence is a miss everywhere else in this
-- schema. That belongs with quit habits, which invert the reading on purpose.
--
-- ── habits.amount_log ───────────────────────────────────────────────────────
-- [{ "date": "2026-10-13", "value": 500, "at": "2026-10-13T07:12:00.000Z" }]
-- One entry per amount logged; a day's total is the sum of its entries.
-- Entries rather than a per-day total, so taking one off removes the last thing
-- logged rather than guessing a step, and so two devices' logs could one day
-- be merged entry by entry instead of one total overwriting the other.
-- `at` is null for an amount logged on a later day: back-dated, with no claim
-- about when — the rule completion_log (0043) follows.
--
-- ── What completed_dates means for a measured habit ─────────────────────────
-- One entry for each day whose total reached the target, and nothing for a day
-- that fell short. So the streak, every rate, Analytics and the research export
-- go on counting days met without knowing about amounts at all; the amounts
-- are there for the screens that show progress within a day.
--
-- Additive and nullable: existing rows and clients are untouched. Idempotent.
-- ============================================================================

alter table public.habits
  add column if not exists measure jsonb;

alter table public.habits
  add column if not exists amount_log jsonb not null default '[]'::jsonb;

comment on column public.habits.measure is
  'Null for a habit counted in taps. Otherwise {kind: amount|minutes, target, '
  'unit}: an at-least target for one due day (migration 0051).';

comment on column public.habits.amount_log is
  'Append-only log of amounts logged: [{date, value, at}]. A day''s total is the '
  'sum of its entries; completed_dates holds the day once that total reaches the '
  'target. `at` is null for an amount back-dated to an earlier day.';

notify pgrst, 'reload schema';
