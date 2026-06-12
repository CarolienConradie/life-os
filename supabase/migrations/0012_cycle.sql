-- ============================================================================
-- Migration 0012 — Cycle / period tracking (Phase 1)
--
-- One row per logged period (start/end, flow, symptoms, notes). The app derives
-- cycle phase + predictions on the client; this table is just the history.
-- Sensitive health data — protected by the same per-user RLS as everything else.
--
-- Safe to run repeatedly. Requires the base schema (touch_updated_at) first.
-- ============================================================================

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

alter table public.period_entries enable row level security;
drop policy if exists "period_entries_owner" on public.period_entries;
create policy "period_entries_owner" on public.period_entries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop trigger if exists set_updated_at on public.period_entries;
create trigger set_updated_at before update on public.period_entries
  for each row execute function public.touch_updated_at();
