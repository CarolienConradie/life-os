-- 0022_routine_skipped_steps.sql
--
-- Per-step skipping for routines, plus the whole-routine skip flag that the
-- client already used but never persisted.
--
--   • skipped_step_ids — step ids skipped today (reset daily, like
--     completed_step_ids). A skipped step counts as "handled" for progress.
--   • skipped_on       — date the whole routine was skipped. The client Routine
--     type had `skippedOn` but the schema/mapper/service dropped it, so it lived
--     only in the local cache.
--
-- Both idempotent.

alter table public.routines
  add column if not exists skipped_step_ids text[] not null default '{}';

alter table public.routines
  add column if not exists skipped_on date;

comment on column public.routines.skipped_step_ids is
  'Step ids skipped today (reset daily). A step is completed or skipped, never both.';
comment on column public.routines.skipped_on is
  'Date the whole routine was skipped for the day; reset daily.';
