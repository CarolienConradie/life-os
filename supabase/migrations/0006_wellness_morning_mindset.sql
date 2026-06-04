-- ============================================================================
-- Migration 0006 — Wellness rescale + Morning Mindset system
--
--   • wellness_checkins: 1–5 scales → 1–10; add `focus`; replace `sleep_hours`
--     (hours) with `sleep_quality` (1–10)
--   • profiles: add the persistent affirmation library columns
--   • new `morning_entries` table (gratitude / affirmations / intention) with RLS
--
-- Safe to run on a fresh database too.
-- ============================================================================

-- ── profiles: affirmation library ───────────────────────────────────────────
alter table public.profiles add column if not exists custom_affirmations text[] not null default '{}';
alter table public.profiles add column if not exists favorite_affirmations text[] not null default '{}';

-- ── wellness_checkins: rescale 1–5 → 1–10 and add dimensions ─────────────────
alter table public.wellness_checkins add column if not exists focus int not null default 6;
alter table public.wellness_checkins add column if not exists sleep_quality int not null default 6;
alter table public.wellness_checkins drop column if exists sleep_hours;

-- Replace the old 1–5 bounds with 1–10 (existing 1–5 values remain valid).
alter table public.wellness_checkins drop constraint if exists wellness_checkins_mood_check;
alter table public.wellness_checkins drop constraint if exists wellness_checkins_energy_check;
alter table public.wellness_checkins drop constraint if exists wellness_checkins_stress_check;
alter table public.wellness_checkins drop constraint if exists wellness_checkins_focus_check;
alter table public.wellness_checkins drop constraint if exists wellness_checkins_sleep_quality_check;

alter table public.wellness_checkins add constraint wellness_checkins_mood_check check (mood between 1 and 10);
alter table public.wellness_checkins add constraint wellness_checkins_energy_check check (energy between 1 and 10);
alter table public.wellness_checkins add constraint wellness_checkins_stress_check check (stress between 1 and 10);
alter table public.wellness_checkins add constraint wellness_checkins_focus_check check (focus between 1 and 10);
alter table public.wellness_checkins add constraint wellness_checkins_sleep_quality_check check (sleep_quality between 1 and 10);

-- ── morning_entries ─────────────────────────────────────────────────────────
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

alter table public.morning_entries enable row level security;
drop policy if exists "morning_entries_owner" on public.morning_entries;
create policy "morning_entries_owner" on public.morning_entries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
