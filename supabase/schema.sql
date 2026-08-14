-- ============================================================================
-- LifeOS — Supabase schema
-- Run this in the Supabase SQL editor (or `supabase db push`) to provision the
-- backend. Every table is scoped to the authenticated user via row-level
-- security, so the public anon key is safe to ship in the client bundle.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ── profiles ────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default 'Friend',
  focus_areas text[] not null default '{}',
  preferred_routine_times text[] not null default '{}',
  habit_goal int not null default 3,
  wellness_priorities text[] not null default '{}',
  custom_affirmations text[] not null default '{}',
  favorite_affirmations text[] not null default '{}',
  vision_statement text,
  -- User-defined task categories, habit categories and routine types, keyed by
  -- surface: { "task": [{id,label,icon,color}], "habit": [...], "routine": [...] }.
  -- Account-scoped rather than device-local so every device resolves the same ids.
  custom_categories jsonb not null default '{}'::jsonb,
  onboarding_complete boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── core values (top of the life-design hierarchy) ──────────────────────────
-- (named core_values — VALUES is a reserved SQL keyword)
create table if not exists public.core_values (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists core_values_user_idx on public.core_values (user_id);

-- ── tasks ───────────────────────────────────────────────────────────────────
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text,
  category text not null default 'personal'
    check (category in ('work','health','personal','learning','social')),
  priority text not null default 'medium'
    check (priority in ('none','low','medium','high')),
  recurrence text not null default 'none'
    check (recurrence in
      ('none','daily','weekdays','weekly','biweekly','monthly','quarterly','yearly','custom')),
  -- JS weekday numbers for 'custom' recurrence.
  recurrence_days integer[],
  -- Intended day-of-month (1-31) for monthly/quarterly/yearly recurrence, so
  -- roll-forward clamps to it rather than drifting (see 0019).
  recurrence_anchor_day smallint
    check (recurrence_anchor_day is null or recurrence_anchor_day between 1 and 31),
  due_date date,
  completed boolean not null default false,
  completed_at timestamptz,
  -- Manual drag-order position. NULL = never hand-ordered (see 0017).
  sort_index integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_user_idx on public.tasks (user_id);
-- Speeds up the Today / Upcoming / Weekly date-range queries.
create index if not exists tasks_user_due_idx on public.tasks (user_id, due_date);
create index if not exists tasks_user_sort_idx on public.tasks (user_id, sort_index);

-- ── habits ──────────────────────────────────────────────────────────────────
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  description text,
  icon text not null default 'sparkles-outline',
  color text not null default '#7E9B8A',
  -- No CHECK on either: the valid sets live in the client, which owns the
  -- user's custom categories and the cadence vocabulary (see migration 0036).
  category text not null default 'health',
  cadence text not null default 'daily',
  target_per_period int not null default 1,
  -- Multiset of ISO dates: one entry per logged completion.
  completed_dates text[] not null default '{}',
  reminder_enabled boolean not null default false,
  reminder_time text,                 -- 'HH:mm'
  reminder_weekday int,               -- JS day 0=Sun..6=Sat (weekly cadence)
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists habits_user_idx on public.habits (user_id);

-- ── routines ────────────────────────────────────────────────────────────────
create table if not exists public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  -- No CHECK: user-defined routine types are uuids the DB can't know (see 0036).
  type text not null default 'morning',
  -- steps is an ordered jsonb array of { id, title, timeBlock?, durationMinutes? }
  steps jsonb not null default '[]',
  completed_step_ids text[] not null default '{}',
  last_completed_on date,
  -- History of explicit whole-routine skips (ISO dates), one entry per skip.
  skipped_dates text[] not null default '{}',
  -- History of whole-routine completions (ISO dates), one entry per day done.
  completed_dates text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists routines_user_idx on public.routines (user_id);

-- ── goals (long-term) ───────────────────────────────────────────────────────
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text,
  type text not null default 'growth'
    check (type in ('fitness','learning','career','growth','mindset')),
  horizon text not null default 'quarter'
    check (horizon in ('vision','year','quarter','month','week')),
  -- the core value this goal serves (ladders the goal up to a value)
  value_id uuid references public.core_values (id) on delete set null,
  -- the higher-horizon goal this one rolls up into (self-reference)
  parent_goal_id uuid references public.goals (id) on delete set null,
  target_date date,
  -- milestones: jsonb array of { id, title, completed, completedAt?, targetDate? }
  milestones jsonb not null default '[]',
  linked_task_ids text[] not null default '{}',
  linked_habit_ids text[] not null default '{}',
  status text not null default 'active' check (status in ('active','completed','archived')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists goals_user_idx on public.goals (user_id);
create index if not exists goals_parent_idx on public.goals (parent_goal_id);

-- ── wellness check-ins ──────────────────────────────────────────────────────
create table if not exists public.wellness_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  mood int not null check (mood between 1 and 10),
  energy int not null check (energy between 1 and 10),
  focus int not null default 6 check (focus between 1 and 10),
  stress int not null check (stress between 1 and 10),
  sleep_quality int not null default 6 check (sleep_quality between 1 and 10),
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, date)
);
create index if not exists wellness_user_idx on public.wellness_checkins (user_id);

-- ── morning mindset entries ─────────────────────────────────────────────────
create table if not exists public.morning_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  gratitude_list text[] not null default '{}',
  affirmations_used text[] not null default '{}',
  custom_affirmations text[] not null default '{}',
  daily_intention text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, date)
);
create index if not exists morning_user_idx on public.morning_entries (user_id);

-- ── reflections ─────────────────────────────────────────────────────────────
create table if not exists public.reflections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  intention_lived text check (intention_lived in ('yes','partly','no')),
  went_well text not null default '',
  challenged text not null default '',
  learned text not null default '',
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, date)
);
create index if not exists reflections_user_idx on public.reflections (user_id);

-- ── mood check-ins ──────────────────────────────────────────────────────────
-- Append-only: several check-ins per day are expected, so no unique
-- (user_id, date). `date` is the LOCAL calendar day (see 0018).
create table if not exists public.mood_check_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  logged_at timestamptz not null default now(),
  mood smallint not null check (mood between 1 and 5),
  emotions text[] not null default '{}',
  energy smallint not null default 5 check (energy between 1 and 10),
  stress smallint not null default 5 check (stress between 1 and 10),
  note text,
  cause text,
  action text,
  created_at timestamptz not null default now()
);
create index if not exists mood_check_ins_user_idx on public.mood_check_ins (user_id);
create index if not exists mood_check_ins_user_date_idx
  on public.mood_check_ins (user_id, date desc);

-- ── cycle / period tracking ─────────────────────────────────────────────────
-- One row per logged period; phase + predictions are derived on the client.
create table if not exists public.period_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  start_date date not null,
  end_date date,
  flow text check (flow in ('light','medium','heavy')),
  symptoms text[] not null default '{}',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists period_entries_user_idx on public.period_entries (user_id);
create index if not exists period_entries_user_start_idx on public.period_entries (user_id, start_date);

-- ── updated_at trigger ──────────────────────────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end; $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','core_values','tasks','habits','routines','goals','period_entries'] loop
    execute format(
      'drop trigger if exists set_updated_at on public.%I;
       create trigger set_updated_at before update on public.%I
       for each row execute function public.touch_updated_at();', t, t);
  end loop;
end $$;

-- ── Row-level security ──────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.core_values enable row level security;
alter table public.tasks enable row level security;
alter table public.habits enable row level security;
alter table public.routines enable row level security;
alter table public.goals enable row level security;
alter table public.wellness_checkins enable row level security;
alter table public.morning_entries enable row level security;
alter table public.reflections enable row level security;
alter table public.mood_check_ins enable row level security;
alter table public.period_entries enable row level security;

-- profiles: a user owns the row whose id equals their auth id
drop policy if exists "profiles_self" on public.profiles;
create policy "profiles_self" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

-- generic owner policy for the per-user tables
do $$
declare t text;
begin
  foreach t in array array['core_values','tasks','habits','routines','goals','wellness_checkins','morning_entries','reflections','mood_check_ins','period_entries'] loop
    execute format('drop policy if exists "%s_owner" on public.%I;', t, t);
    execute format(
      'create policy "%s_owner" on public.%I
         for all using (auth.uid() = user_id) with check (auth.uid() = user_id);',
      t, t);
  end loop;
end $$;
