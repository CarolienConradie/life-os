-- 0026_task_estimate.sql
--
-- estimate_minutes — an optional, rough time estimate for a task (in whole
-- minutes). Powers a per-task "~30m" label and a gentle "your day is about ~2h"
-- total, and lays the groundwork for future planning / time-blocking. NULL =
-- no estimate. Idempotent: safe to run more than once.

alter table public.tasks
  add column if not exists estimate_minutes integer
    check (estimate_minutes is null or estimate_minutes >= 0);

comment on column public.tasks.estimate_minutes is
  'Optional rough time estimate for the task, in whole minutes. NULL = unestimated.';
