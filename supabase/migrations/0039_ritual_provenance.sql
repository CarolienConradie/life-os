-- ============================================================================
-- Migration 0039 — recorded_at + timezone on the two ritual tables
--
-- `morning_entries.date` and `reflections.date` say which day an entry is
-- *about*. Nothing said when it was actually written, or where. Since the
-- catch-up window lets a missed ritual be completed up to two days late, those
-- are now routinely different facts, and an analysis that cannot separate them
-- will read a Friday reconstruction of Tuesday as a Tuesday observation.
--
-- `daily_state_checkins` (0037) has carried these from the start; this brings
-- the two older ritual tables in line.
--
--   date         local calendar day the entry is about
--   recorded_at  instant it was written
--   timezone     IANA zone it was written in, when the client can report one
--
-- `recorded_at` is backfilled from `created_at` — for rows written before the
-- catch-up window existed, entry was same-day by construction, so that is
-- accurate rather than merely convenient. `timezone` is left NULL for old rows:
-- a guessed zone is worse than a missing one.
--
-- Idempotent.
-- ============================================================================

alter table public.morning_entries add column if not exists recorded_at timestamptz;
alter table public.morning_entries add column if not exists timezone text;
alter table public.reflections add column if not exists recorded_at timestamptz;
alter table public.reflections add column if not exists timezone text;

update public.morning_entries set recorded_at = created_at where recorded_at is null;
update public.reflections set recorded_at = created_at where recorded_at is null;

alter table public.morning_entries alter column recorded_at set default now();
alter table public.reflections alter column recorded_at set default now();
alter table public.morning_entries alter column recorded_at set not null;
alter table public.reflections alter column recorded_at set not null;

comment on column public.morning_entries.recorded_at is
  'When the entry was written. Differs from `date` on a catch-up entry. Rows predating migration 0039 were backfilled from created_at, which was same-day by construction.';
comment on column public.reflections.recorded_at is
  'When the reflection was written. See morning_entries.recorded_at.';
