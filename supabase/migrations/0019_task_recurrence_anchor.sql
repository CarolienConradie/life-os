-- 0019_task_recurrence_anchor.sql
--
-- Two related recurring-task fixes.
--
-- 1. recurrence_anchor_day — the intended day-of-month (1–31) for monthly /
--    quarterly / yearly tasks. Roll-forward clamps to this rather than to the
--    previous (possibly clamped) due date, so "the 31st of every month" recovers
--    to the 31st after a short month instead of permanently drifting to the 28th.
--    NULL = legacy task; the app backfills one from the current due date on its
--    next roll.
--
-- 2. recurrence_days — JS weekday numbers for `custom` recurrence. The column
--    was referenced by neither the schema nor the mappers, so custom-recurrence
--    weekdays never synced. Added here (idempotent) and now mapped.
--
-- Also widens the stale recurrence CHECK: it only allowed
-- none/daily/weekdays/weekly/monthly, so biweekly/quarterly/yearly/custom tasks
-- failed to insert and could never sync. Widening a CHECK is safe — it only
-- permits *more* values, so no existing row can violate it.

alter table public.tasks
  add column if not exists recurrence_anchor_day smallint
    check (recurrence_anchor_day is null or recurrence_anchor_day between 1 and 31);

alter table public.tasks
  add column if not exists recurrence_days integer[];

alter table public.tasks drop constraint if exists tasks_recurrence_check;
alter table public.tasks
  add constraint tasks_recurrence_check
  check (
    recurrence in (
      'none','daily','weekdays','weekly','biweekly','monthly','quarterly','yearly','custom'
    )
  );

comment on column public.tasks.recurrence_anchor_day is
  'Intended day-of-month (1-31) for monthly/quarterly/yearly recurrence; roll-forward clamps to this so the 31st does not drift to the 28th. NULL = legacy.';
