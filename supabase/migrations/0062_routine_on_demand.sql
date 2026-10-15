-- ============================================================================
-- Migration 0062 — on-demand routines
--
-- ── routines.on_demand ──────────────────────────────────────────────────────
-- A routine with no day of its own: it runs when you choose it, or when it
-- stands in for another (a Plan B). It is never due, so it is never on
-- today's list, never reminds, and never counts a day as missed.
--
-- Its own column rather than a value of `days`, because an empty `days`
-- already means every day.
--
-- Additive. Idempotent. Not null, false by default, so every existing routine
-- keeps its schedule, and a client that never names the column (any before
-- this one, and this one for a routine that isn't on demand) keeps syncing.
-- ============================================================================

alter table public.routines add column if not exists on_demand boolean not null default false;

comment on column public.routines.on_demand is
  'Runs only when chosen or standing in for another; never due on a day of its own (migration 0062).';

notify pgrst, 'reload schema';
