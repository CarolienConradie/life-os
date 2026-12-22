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
-- **The SQL editor runs as `postgres`, which bypasses RLS.** Without a user
-- filter these counts aggregate every account in the project — which is how the
-- first run reported more rows than distinct days on three tables that are all
-- `unique (user_id, date)`. Everything below is therefore grouped by `user_id`,
-- and section 0 lists the accounts so you can tell which one is yours.
--
-- It lives here rather than in the app because the anon key sees nothing
-- through RLS and the CLI has no arbitrary-SQL path. Nothing in
-- `supabase/queries/` is a migration — `db push` only reads `migrations/`, so
-- this file is never applied.
--
-- Answers §5 of the research audit (git: ed03860:docs/RESEARCH-AUDIT.md): what history exists, and how much of
-- the pre-baseline `wellness_checkins` series is imputed rather than reported
-- (§3.4).
-- ============================================================================

with

-- ── 0. Accounts ─────────────────────────────────────────────────────────────
-- Which accounts exist, and which one is carrying the data. Everything below is
-- grouped by user so a second (test/demo) account cannot inflate your counts.
accounts as (
  select
    u.id,
    coalesce(p.email, u.email, u.id::text) as who,
    u.created_at
  from auth.users u
  left join public.profiles p on p.id = u.id
),

-- ── 1. Coverage, per user ───────────────────────────────────────────────────
-- `days` vs `span` is the comparison that matters: 40 rows over 400 days is a
-- very different dataset from 40 rows over 45 days. `rows` above `days` on a
-- table keyed unique(user_id, date) would mean the grouping has failed.
coverage as (
  select user_id, 'daily_state_checkins' as t, count(*) as rows,
         count(distinct event_date) as days, min(event_date)::text as first_day,
         max(event_date)::text as last_day,
         coalesce(max(event_date) - min(event_date) + 1, 0) as span
  from public.daily_state_checkins group by user_id
  union all
  select user_id, 'morning_entries', count(*), count(distinct date), min(date)::text,
         max(date)::text, coalesce(max(date) - min(date) + 1, 0)
  from public.morning_entries group by user_id
  union all
  select user_id, 'reflections', count(*), count(distinct date), min(date)::text,
         max(date)::text, coalesce(max(date) - min(date) + 1, 0)
  from public.reflections group by user_id
  union all
  select user_id, 'wellness_checkins', count(*), count(distinct date), min(date)::text,
         max(date)::text, coalesce(max(date) - min(date) + 1, 0)
  from public.wellness_checkins group by user_id
  union all
  select user_id, 'mood_check_ins', count(*), count(distinct date), min(date)::text,
         max(date)::text, coalesce(max(date) - min(date) + 1, 0)
  from public.mood_check_ins group by user_id
  union all
  select user_id, 'ritual_skips', count(*), count(distinct date), min(date)::text,
         max(date)::text, coalesce(max(date) - min(date) + 1, 0)
  from public.ritual_skips group by user_id
  union all
  select user_id, 'day_context', count(*), count(distinct date), min(date)::text,
         max(date)::text, coalesce(max(date) - min(date) + 1, 0)
  from public.day_context group by user_id
  union all
  select user_id, 'habits (active)', count(*), null, null, null, 0
  from public.habits where not archived group by user_id
  union all
  select user_id, 'tasks', count(*), null, null, null, 0
  from public.tasks group by user_id
),

-- ── 2. The imputation check (§3.4), per user ────────────────────────────────
-- QuickLog wrote unmeasured dimensions as literal defaults — focus 6, stress 4,
-- sleep_quality 6 — into NOT NULL columns, so an imputed 6 cannot be told from
-- a reported 6 at row level. It shows in the *distribution*: a spike at exactly
-- those values, far above their neighbours, is the signature.
dims as (
  select user_id, 'focus' as dimension, focus as value from public.wellness_checkins
  union all select user_id, 'stress', stress from public.wellness_checkins
  union all select user_id, 'sleep_quality', sleep_quality from public.wellness_checkins
),
suspect as (
  select
    user_id,
    dimension,
    count(*) filter (
      where (dimension in ('focus', 'sleep_quality') and value = 6)
         or (dimension = 'stress' and value = 4)
    ) as n_at_default,
    count(*) as n_total
  from dims group by user_id, dimension
),

-- ── 3. Ritual entry lag ─────────────────────────────────────────────────────
-- Zero for everything written before the catch-up window existed; a non-zero
-- tail is real catch-up use.
lag as (
  select user_id, (recorded_at::date - date) as lag_days, count(*) as n
  from public.morning_entries group by user_id, lag_days
),

-- ── 4. State check-in completeness ──────────────────────────────────────────
-- A slot answered 2/8 and one answered 8/8 are not comparable observations.
completeness as (
  select
    user_id,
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
  from public.daily_state_checkins group by user_id, slot
),

-- ── 5. Ritual continuity ────────────────────────────────────────────────────
-- Days since each ritual was last done. A ritual that stopped weeks ago is not
-- collecting anything, however good the instrument behind it is.
continuity as (
  select user_id, 'morning' as ritual, (current_date - max(date)) as days_since
  from public.morning_entries group by user_id
  union all
  select user_id, 'evening', (current_date - max(date))
  from public.reflections group by user_id
)

select '0. accounts' as section, who as label,
       'created ' || created_at::date as value
from accounts

union all
select '1. coverage · ' || a.who, c.t,
       c.rows || ' rows · ' || coalesce(c.days::text, '—') || ' days · '
         || coalesce(c.first_day, '—') || ' → ' || coalesce(c.last_day, '—')
         || ' · span ' || c.span
from coverage c join accounts a on a.id = c.user_id

union all
select '2. imputed wellness · ' || a.who, s.dimension,
       s.n_at_default || ' of ' || s.n_total || ' at the QuickLog default ('
         || round(100.0 * s.n_at_default / nullif(s.n_total, 0), 1) || '%)'
from suspect s join accounts a on a.id = s.user_id

union all
select '3. entry lag · ' || a.who, 'lag ' || l.lag_days || ' day(s)', l.n || ' entries'
from lag l join accounts a on a.id = l.user_id

union all
select '4. state completeness · ' || a.who, c.slot,
       c.check_ins || ' check-ins · ' || c.avg_answered || ' answered on average'
from completeness c join accounts a on a.id = c.user_id

union all
select '5. ritual continuity · ' || a.who, c.ritual,
       'last done ' || c.days_since || ' days ago'
from continuity c join accounts a on a.id = c.user_id

order by section, label;
