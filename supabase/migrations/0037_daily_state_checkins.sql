-- ============================================================================
-- Migration 0037 — daily_state_checkins
--
-- The research layer's one new entity: a self-reported psychological STATE
-- measurement, taken twice a day.
--
-- Why a new table rather than extending `wellness_checkins`:
--   • wellness_checkins is unique(user_id, date) — it cannot hold two
--     observations per day, and changing its unique key is a destructive
--     migration on the only historical state series in the database.
--   • its five measure columns are NOT NULL, so a partially-answered check-in
--     is impossible and an unanswered question is indistinguishable from a
--     reported one. That is exactly how imputed values (a literal `focus: 6`)
--     ended up in the historical rows. Here every measure is NULLABLE and
--     never defaulted: NULL means "not answered", full stop.
--   • wellness_checkins has no live writer (its screen is retired). It stays
--     frozen and readable; nothing about it changes.
--
-- Why one table with a `slot` discriminator rather than morning_state +
-- evening_state: identical shape and lifecycle, so one store, one service, one
-- sync handler and one set of tests. The analytical layer pivots on `slot`.
--
-- Column groups:
--   shared        mood, energy, stress, anxiety, connection
--   morning-only  motivation, sleep_quality, restedness
--   evening-only  loneliness, life_satisfaction, self_efficacy, self_trust,
--                 agency, meaning
--
-- There is deliberately NO constraint forcing the off-slot columns to be null.
-- Which question is asked in which ritual is a UX decision that will be tuned
-- during baseline; encoding it here would turn every such tweak into a
-- migration. The `slot` column plus the documented groups are enough.
--
-- Time integrity: `event_date` is the LOCAL calendar day the state refers to;
-- `recorded_at` is the instant it was entered; `timezone` is the IANA zone it
-- was entered in. These are three different facts and retrospective entry makes
-- them diverge, which is precisely what research needs to be able to see.
--
-- Idempotent: safe to run more than once.
-- ============================================================================

create table if not exists public.daily_state_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,

  -- Local calendar day the state refers to.
  event_date date not null,
  slot text not null check (slot in ('morning', 'evening')),

  -- When the answer was actually given, and where. Diverges from event_date on
  -- any retrospective entry — do not derive one from the other.
  recorded_at timestamptz not null default now(),
  timezone text,

  -- Where the value came from. 'manual' is a live answer; the others mark data
  -- that was moved or inferred and must never be read as a fresh response.
  source text not null default 'manual'
    check (source in ('manual', 'migrated_local', 'legacy_wellness', 'import')),

  -- ── measures: all 1–10, all NULLABLE, never defaulted ────────────────────
  -- shared
  mood smallint check (mood between 1 and 10),
  energy smallint check (energy between 1 and 10),
  stress smallint check (stress between 1 and 10),
  anxiety smallint check (anxiety between 1 and 10),
  connection smallint check (connection between 1 and 10),
  -- morning
  motivation smallint check (motivation between 1 and 10),
  sleep_quality smallint check (sleep_quality between 1 and 10),
  restedness smallint check (restedness between 1 and 10),
  -- evening
  loneliness smallint check (loneliness between 1 and 10),
  life_satisfaction smallint check (life_satisfaction between 1 and 10),
  self_efficacy smallint check (self_efficacy between 1 and 10),
  self_trust smallint check (self_trust between 1 and 10),
  agency smallint check (agency between 1 and 10),
  meaning smallint check (meaning between 1 and 10),

  note text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- One check-in per slot per day. The client upserts on this key.
  unique (user_id, event_date, slot)
);

create index if not exists daily_state_user_idx
  on public.daily_state_checkins (user_id);
create index if not exists daily_state_user_date_idx
  on public.daily_state_checkins (user_id, event_date desc);

-- Unlike wellness_checkins / morning_entries / reflections, this table carries
-- updated_at from day one so the client can reconcile with last-write-wins.
drop trigger if exists set_updated_at on public.daily_state_checkins;
create trigger set_updated_at before update on public.daily_state_checkins
  for each row execute function public.touch_updated_at();

alter table public.daily_state_checkins enable row level security;
drop policy if exists "daily_state_checkins_owner" on public.daily_state_checkins;
create policy "daily_state_checkins_owner" on public.daily_state_checkins
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
