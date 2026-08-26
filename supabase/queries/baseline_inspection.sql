-- ============================================================================
-- Baseline inspection — run once, before trusting any historical series.
--
-- Read-only. Paste into the Supabase SQL editor and run.
--
-- **It is one statement on purpose.** The editor only shows the result of the
-- LAST statement in a script, so a file of six separate queries silently
-- discards five of them. Everything below is unioned into a single tall
-- result: `section | label | value`.
--
-- It needs an authenticated session, which is why it lives here rather than in
-- the app: the anon key sees nothing through RLS, and the CLI has no
-- arbitrary-SQL path. Nothing in `supabase/queries/` is a migration — `db push`
-- only reads `migrations/`, so this file is never applied.
--
-- Answers §5 of docs/RESEARCH-AUDIT.md: what history exists, and how much of
-- the pre-baseline `wellness_checkins` series is imputed rather than reported
-- (§3.4).
-- ============================================================================

with

-- ── 1. Coverage ─────────────────────────────────────────────────────────────
-- `days_covered` vs `span` is the comparison that matters: 40 rows over 400
-- days is a very different dataset from 40 rows over 45 days.
coverage as (
  select 'daily_state_checkins' as t, count(*) as rows, count(distinct event_date) as days,
         min(event_date)::text as first_day, max(event_date)::text as last_day,
         coalesce(max(event_date) - min(event_date) + 1, 0) as span
  from public.daily_state_checkins
  union all
  select 'morning_entries', count(*), count(distinct date), min(date)::text, max(date)::text,
         coalesce(max(date) - min(date) + 1, 0) from public.morning_entries
  union all
  select 'reflections', count(*), count(distinct date), min(date)::text, max(date)::text,
         coalesce(max(date) - min(date) + 1, 0) from public.reflections
  union all
  select 'wellness_checkins', count(*), count(distinct date), min(date)::text, max(date)::text,
         coalesce(max(date) - min(date) + 1, 0) from public.wellness_checkins
  union all
  select 'mood_check_ins', count(*), count(distinct date), min(date)::text, max(date)::text,
         coalesce(max(date) - min(date) + 1, 0) from public.mood_check_ins
  union all
  select 'habits', count(*), null, null, null, 0 from public.habits where not archived
  union all
  select 'tasks', count(*), null, null, null, 0 from public.tasks
  union all
  select 'ritual_skips', count(*), count(distinct date), min(date)::text, max(date)::text,
         coalesce(max(date) - min(date) + 1, 0) from public.ritual_skips
  union all
  select 'day_context', count(*), count(distinct date), min(date)::text, max(date)::text,
         coalesce(max(date) - min(date) + 1, 0) from public.day_context
),

-- ── 2. The imputation check (§3.4) ──────────────────────────────────────────
-- QuickLog wrote unmeasured dimensions as literal defaults — focus 6, stress 4,
-- sleep_quality 6 — into NOT NULL columns, so an imputed 6 is indistinguishable
-- from a reported 6 at row level. It shows up in the *distribution*: a spike at
-- exactly those values far above their neighbours is the signature.
dims as (
  select 'mood' as dimension, mood as value from public.wellness_checkins
  union all select 'energy', energy from public.wellness_checkins
  union all select 'focus', focus from public.wellness_checkins
  union all select 'stress', stress from public.wellness_checkins
  union all select 'sleep_quality', sleep_quality from public.wellness_checkins
),
dim_totals as (select dimension, count(*) as n from dims group by dimension),
suspect as (
  select
    d.dimension,
    count(*) as n_at_default,
    t.n as n_total
  from dims d
  join dim_totals t using (dimension)
  where (d.dimension in ('focus', 'sleep_quality') and d.value = 6)
     or (d.dimension = 'stress' and d.value = 4)
  group by d.dimension, t.n
),

-- ── 3. Ritual entry lag ─────────────────────────────────────────────────────
lag AS (
  select (recorded_at::date - date) as lag_days, count(*) as n
  from public.morning_entries group by 1
),

-- ── 4. State check-in completeness ──────────────────────────────────────────
completeness as (
  select
    slot,
    count(*) as check_ins,
    round(avg(
      (mood is not null)::int + (energy is not null)::int + (stress is not null)::int
      + (anxiety is not null)::int + (connection is not null)::int
      + (motivation is not null)::int + (sleep_quality is not null)::int
      + (restedness is not null)::int + (loneliness is not null)::int
      + (life_satisfaction is not null)::int + (self_efficacy is not null)::int
      + (self_trust is not null)::int + (agency is not null)::int
      + (meaning is not null)::int
    ), 2) as avg_answered
  from public.daily_state_checkins
  group by slot
)

select '1. coverage' as section,
       t as label,
       rows || ' rows · ' || coalesce(days::text, '—') || ' days · '
         || coalesce(first_day, '—') || ' → ' || coalesce(last_day, '—')
         || ' · span ' || span as value
from coverage

union all
select '2. likely-imputed wellness values',
       dimension,
       n_at_default || ' of ' || n_total || ' rows sit at the QuickLog default ('
         || round(100.0 * n_at_default / nullif(n_total, 0), 1) || '%)'
from suspect

union all
select '2. likely-imputed wellness values',
       'all-three-at-default rows',
       count(*) filter (where focus = 6 and stress = 4 and sleep_quality = 6)
         || ' of ' || count(*) || ' wellness rows'
from public.wellness_checkins

union all
select '3. morning entry lag', 'lag ' || lag_days || ' day(s)', n || ' entries' from lag

union all
select '4. state completeness', slot,
       check_ins || ' check-ins · ' || avg_answered || ' questions answered on average'
from completeness

order by section, label;
