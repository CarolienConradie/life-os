-- 0020_task_steps_and_time.sql
--
-- Three additions to the tasks table.
--
-- 1. steps — a JSONB array of subtasks (Microsoft To Do "Steps"):
--    [{ id, title, completed }]. Lets a task be broken into checkable parts.
--    Defaults to an empty array so existing rows read back as "no steps".
--
-- 2. due_time / reminder_enabled — these already existed on the client Task type
--    but were never persisted (the mappers and service dropped them), so a task's
--    time-of-day and reminder opt-in lived only in the local cache and were lost
--    on another device. Adding the columns lets them sync. reminder_enabled is a
--    per-device notification opt-in, but the *intent* is now shared.
--
-- All idempotent: safe to run more than once.

alter table public.tasks
  add column if not exists steps jsonb not null default '[]'::jsonb;

alter table public.tasks
  add column if not exists due_time text;

alter table public.tasks
  add column if not exists reminder_enabled boolean not null default false;

comment on column public.tasks.steps is
  'JSONB array of subtasks: [{id, title, completed}]. Microsoft To Do-style steps.';
comment on column public.tasks.due_time is
  'Optional time of day the task is due, HH:mm. Requires due_date to be meaningful.';
comment on column public.tasks.reminder_enabled is
  'When true, the app schedules a local reminder at due_date + due_time.';
