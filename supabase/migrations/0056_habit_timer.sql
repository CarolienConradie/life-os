-- ============================================================================
-- Migration 0056 — a timer on a habit measured in minutes
--
-- ── habits.timer_started_at ─────────────────────────────────────────────────
-- When a running timer was started; null when none is running. The minutes are
-- worked out from it when the timer is stopped, so a timer survives the app
-- being closed, reloaded or backgrounded — and, being on the row, can be
-- started on one device and stopped on another. Stopping writes the minutes
-- into `amount_log` (0051) like any other amount, against the day the session
-- began, and clears this.
--
-- Additive. Idempotent.
-- ============================================================================

alter table public.habits
  add column if not exists timer_started_at timestamptz;

comment on column public.habits.timer_started_at is
  'When a running timer on a minutes habit began; null when none is running '
  '(migration 0056).';

notify pgrst, 'reload schema';
