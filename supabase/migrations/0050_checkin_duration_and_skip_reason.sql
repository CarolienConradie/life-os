-- ============================================================================
-- Migration 0050 — how long a check-in took, and why a habit was skipped
--
-- Two measurements about the *act of recording* rather than about the day, and
-- both only fill forward.
--
-- ── daily_state_checkins.duration_ms ────────────────────────────────────────
-- How long the check-in screen was open and in front of the person before they
-- saved. A month of answers given in four seconds each is a different
-- instrument from a month of considered ones, and nothing in the dataset could
-- tell them apart.
--
-- Stored raw, with no threshold applied here. Daily check-ins get faster as the
-- questions become familiar, and people read at different speeds, so "too
-- fast" is judged in the analysis against the person's own pace in the same
-- window (`utils/analytics/responseQuality.ts`) — a rule that can change and be
-- rerun over everything already collected. A rule applied at capture time would
-- destroy the data it disagreed with.
--
-- Null is the normal case, not an error. It means the time taken is unknown —
-- an entry written before this shipped, one interrupted by the app going to the
-- background (where elapsed time stops being time spent), or an edit, which
-- keeps the duration of the answer it edits. This column is never an estimate.
--
-- Milliseconds because that is what the clock gives; nothing reads it at finer
-- than whole seconds.
--
-- ── habits.skips[].reason ───────────────────────────────────────────────────
-- No schema change: `skips` is JSONB (0021) and the new key rides along. The
-- column comment is updated because it documents the shape, and a comment that
-- lists four of five keys is worse than none.
--
-- The reason is a small closed set — ill, travelling, no_time, chose_not_to,
-- forgot — plus `other`, and it is optional. "Forgot" against "chose not to" is
-- the most informative distinction in the whole skip record and the free-text
-- note could never be counted. A skip recorded before this shipped has no
-- reason, which is not `other`: it is a reason nobody was asked for.
--
-- Idempotent.
-- ============================================================================

alter table public.daily_state_checkins
  add column if not exists duration_ms integer;

-- A negative duration is a clock that went backwards, not a fast answer.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'daily_state_checkins_duration_nonneg'
  ) then
    alter table public.daily_state_checkins
      add constraint daily_state_checkins_duration_nonneg
      check (duration_ms is null or duration_ms >= 0);
  end if;
end $$;

comment on column public.daily_state_checkins.duration_ms is
  'Milliseconds the check-in screen was open and foregrounded before saving. '
  'Null = unknown: predates migration 0050, or the fill was interrupted by a '
  'background transition, where elapsed time is no longer time spent.';

comment on column public.habits.skips is
  'JSONB array of {date, keepStreak, note?, reason?, createdAt}: excused skips / '
  'owned misses. `reason` is one of ill, travelling, no_time, chose_not_to, '
  'forgot, other (migration 0050); absent means the skip predates it.';
