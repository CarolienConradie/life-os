-- 0034_tasks_recurrence_days_nullable.sql
--
-- Allow NULL in tasks.recurrence_days.
--
-- The column was NOT NULL with a '{}' default, but the client sends an
-- explicit NULL for every task that isn't custom-recurrence — and an explicit
-- NULL overrides a column default. Every create failed with
--   23502 null value in column "recurrence_days" violates not-null constraint
-- which silently stopped task sync between devices.
--
-- The client is being fixed to omit the field instead, but that needs a
-- deploy; this makes the currently-deployed build work immediately, and makes
-- the column tolerant of both spellings of "no specific days" (NULL and '{}')
-- rather than depending on every writer choosing the right one.
--
-- The reader already treats both identically (`row.recurrence_days ?? undefined`).
-- The default stays, so writers that omit the column still get '{}'.
--
-- Idempotent: safe to run more than once.

alter table public.tasks
  alter column recurrence_days drop not null;

comment on column public.tasks.recurrence_days is
  'JS weekday numbers for custom recurrence. NULL or {} both mean "no specific days".';
