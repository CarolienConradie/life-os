-- 0021_habit_fields.sql
--
-- Adds the habit columns the client Habit type has always carried but that the
-- schema, mappers, and habitsService never persisted — so they lived only in
-- the local AsyncStorage cache and silently did NOT sync across devices:
--
--   • unit               — display unit for multi-count habits ('min', 'glasses'…)
--   • skips              — excused/owned skip log (the whole habit-skip feature)
--   • schedule_days      — 'specificDays' cadence weekdays
--   • interval_days /
--     interval_start_date— 'interval' cadence ("every N days")
--   • month_day          — 'monthly' cadence day-of-month
--   • nth_week /
--     nth_weekday        — 'nthWeekday' cadence ("2nd Tuesday")
--   • linked_goal_ids    — goals a habit supports
--
-- Without these, a non-daily/weekly habit or any logged skip was lost on another
-- device. All idempotent.

alter table public.habits add column if not exists unit text;
alter table public.habits add column if not exists skips jsonb not null default '[]'::jsonb;
alter table public.habits add column if not exists schedule_days integer[];
alter table public.habits add column if not exists interval_days integer;
alter table public.habits add column if not exists interval_start_date date;
alter table public.habits add column if not exists month_day smallint;
alter table public.habits add column if not exists nth_week smallint;
alter table public.habits add column if not exists nth_weekday smallint;
alter table public.habits add column if not exists linked_goal_ids text[];

comment on column public.habits.unit is
  'Optional display unit for multi-count habits (min, glasses, pages, reps…). Progress is still whole completions toward target_per_period.';
comment on column public.habits.skips is
  'JSONB array of {date, keepStreak, note?, createdAt}: excused skips / owned misses.';
