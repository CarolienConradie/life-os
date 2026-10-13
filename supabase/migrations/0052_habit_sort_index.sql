-- ============================================================================
-- Migration 0052 — the order you keep your habits in
--
-- Habits were ordered by time and then by name, and nothing else: a person who
-- wanted their water habit at the top of the morning had no way to say so.
-- `sort_index` is the hand-chosen position, the same column tasks got in 0017.
--
-- It orders habits *within* a part of the day. The day's shape still leads —
-- open before handled, morning before evening — so a hand-ordered evening habit
-- can never climb above breakfast. NULL means never hand-ordered and falls back
-- to time, then name, behind any habit that has been placed.
--
-- No backfill; additive and nullable. Idempotent.
-- ============================================================================

alter table public.habits
  add column if not exists sort_index integer;

comment on column public.habits.sort_index is
  'Hand-chosen position within a part of the day (migration 0052). NULL = never '
  'hand-ordered; falls back to time, then name.';

notify pgrst, 'reload schema';
