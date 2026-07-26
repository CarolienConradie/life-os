-- 0023_routine_started_at_and_backup.sql
--
--   • started_at        — ISO timestamp of when today's routine run began
--     (reset daily by the client). Editable, so "started at 6am" can be
--     corrected to 7 when life happens.
--   • backup_routine_id — optional linked "Plan B" routine to run instead on a
--     rough day.
--   • duration_minutes  — a whole-routine duration you can set directly (± in the
--     builder); when null the app falls back to the sum of step durations.
--
-- Step-level fields (durationMinutes, essential) live inside the existing `steps`
-- JSONB column, so they need no schema change. All idempotent.

alter table public.routines add column if not exists started_at timestamptz;
alter table public.routines add column if not exists backup_routine_id text;
alter table public.routines add column if not exists duration_minutes integer;

comment on column public.routines.started_at is
  'ISO timestamp of when today''s run began; reset daily by the client. Editable.';
comment on column public.routines.backup_routine_id is
  'Optional linked lighter/alternate routine to run on a rough day.';
comment on column public.routines.duration_minutes is
  'Whole-routine duration in minutes (user-set); null falls back to the sum of step durations.';
