-- ============================================================================
-- Migration 0071 — ui_events: how the app itself is used
--
-- Which screens are opened and for how long, and a handful of named taps: a
-- habit ticked, a routine step done or skipped, a task captured. The business
-- plan asks for this from phase 1. It is what decides which features a future
-- e-ink device needs, and it will feed a "Your time in LifeOS" screen whose
-- number is meant to go down.
--
-- ── What a row is not ──────────────────────────────────────────────────────
-- Content. `name` is a screen or control id from the app's own code —
-- "Dashboard", "habit.tick" — never a title, a note or anything typed, and the
-- check below holds it to an identifier's shape, so a sentence cannot land in
-- it by mistake. Nothing here points at a task, habit or routine either.
--
-- ── Writes ─────────────────────────────────────────────────────────────────
-- Insert-only from the app, in batches through the outbox: a busy morning is a
-- few requests, not hundreds. `id` is made on the device, so a batch replayed
-- after its response was lost inserts nothing twice.
--
-- A screen view is stamped with when the screen came into view and carries how
-- long it stayed there, so a tap falls inside the view of the screen it was
-- made on.
--
-- Owner-scoped like every other table, closed to anon (grants as 0047), and not
-- published to realtime: no other device needs to hear about a tap.
--
-- Additive. Idempotent.
-- ============================================================================

create table if not exists public.ui_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- When the screen came into view, or when the tap happened, by the device.
  occurred_at timestamptz not null,
  kind text not null,
  name text not null,
  -- Time on screen, for a screen view. A tap has none.
  duration_ms integer,
  -- 'ios', 'android', 'web-touch' (a phone or tablet browser) or 'web-desktop'.
  device text not null,
  created_at timestamptz not null default now(),
  constraint ui_events_kind check (kind in ('screen_view', 'tap')),
  constraint ui_events_name_is_an_id check (name ~ '^[A-Za-z][A-Za-z0-9_.]{0,63}$'),
  constraint ui_events_duration check (
    duration_ms is null or (kind = 'screen_view' and duration_ms >= 0)
  ),
  constraint ui_events_device check (device ~ '^[a-z][a-z-]{0,31}$')
);

create index if not exists ui_events_user_time_idx
  on public.ui_events (user_id, occurred_at desc);

alter table public.ui_events enable row level security;

drop policy if exists "ui_events_owner" on public.ui_events;
create policy "ui_events_owner" on public.ui_events
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.ui_events to authenticated;
revoke all on public.ui_events from anon;

comment on table public.ui_events is
  'Screen views (with time on screen) and named taps; never content (migration 0071).';

notify pgrst, 'reload schema';
