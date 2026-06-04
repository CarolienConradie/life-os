-- ============================================================================
-- Migration 0009 — Values & Vision (the life-design foundation)
--
--   • profiles.vision_statement — a one-line "life I'm building toward"
--   • new `core_values` table (the user's core values; sort_order = priority)
--     with updated_at trigger + RLS
--
-- (Table is core_values, not "values" — VALUES is a reserved SQL keyword.)
-- Safe to run repeatedly.
-- ============================================================================

alter table public.profiles add column if not exists vision_statement text;

create table if not exists public.core_values (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists core_values_user_idx on public.core_values (user_id);

-- updated_at trigger (touch_updated_at defined in schema.sql)
drop trigger if exists set_updated_at on public.core_values;
create trigger set_updated_at before update on public.core_values
  for each row execute function public.touch_updated_at();

-- row-level security
alter table public.core_values enable row level security;
drop policy if exists "core_values_owner" on public.core_values;
create policy "core_values_owner" on public.core_values
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
