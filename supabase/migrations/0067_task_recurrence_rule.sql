-- ============================================================================
-- Migration 0067 — a task's repeat as a rule
--
-- ── tasks.recurrence_rule ───────────────────────────────────────────────────
-- { "freq": "day" | "week" | "month" | "year", "every": n, "start": "YYYY-MM-DD",
--   "weekdays"?: [0–6], "monthDay"?: 1–31 | -1, "nth"?: 1–4 | -1, "weekday"?: 0–6,
--   "fromDone"?: true, "until"?: "YYYY-MM-DD", "count"?: n }
--
-- Repeats were presets — daily, weekly, monthly and a few more — walked forward
-- from the current due date: no every-3-days, no 2nd Tuesday or last day of the
-- month, no "from when it's done", no end; and moving a weekly task's date
-- moved its weekday for good. A rule says all of it, anchored to its own start.
-- `recurrence` keeps the nearest preset, so a client from before still reads
-- something sensible.
--
-- Additive. Idempotent. A task without a rule is untouched, so a client before
-- this migration keeps syncing; one that saves a rule needs it.
-- ============================================================================

alter table public.tasks add column if not exists recurrence_rule jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tasks_recurrence_rule_object') then
    alter table public.tasks
      add constraint tasks_recurrence_rule_object
      check (recurrence_rule is null or jsonb_typeof(recurrence_rule) = 'object');
  end if;
end;
$$;

comment on column public.tasks.recurrence_rule is
  'The repeat as a rule: {freq, every, start, weekdays?, monthDay?, nth?, weekday?, fromDone?, until?, count?} (migration 0067).';

notify pgrst, 'reload schema';
