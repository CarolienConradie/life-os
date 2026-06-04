-- ============================================================================
-- Migration 0008 — Long-term goals
--
-- Adds the `goals` table (with milestones in jsonb and linked task/habit id
-- arrays), an updated_at trigger, and row-level security.
--
-- Safe to run repeatedly.
-- ============================================================================

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text,
  type text not null default 'growth'
    check (type in ('fitness','learning','career','growth','mindset')),
  target_date date,
  milestones jsonb not null default '[]',
  linked_task_ids text[] not null default '{}',
  linked_habit_ids text[] not null default '{}',
  status text not null default 'active' check (status in ('active','completed','archived')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists goals_user_idx on public.goals (user_id);

-- updated_at trigger
drop trigger if exists set_updated_at on public.goals;
create trigger set_updated_at before update on public.goals
  for each row execute function public.touch_updated_at();

-- row-level security
alter table public.goals enable row level security;
drop policy if exists "goals_owner" on public.goals;
create policy "goals_owner" on public.goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
