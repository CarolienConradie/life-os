-- 0018_mood_check_ins.sql
--
-- Mood is one of the six core LifeOS experiences but has never had a table:
-- `moodCheckInStore` only ever wrote to AsyncStorage, so every check-in was
-- lost on reinstall or device change, and nothing synced across devices.
--
-- Unlike morning_entries / reflections (one row per day, upserted), mood is
-- **append-only**: a user can check in several times a day and each entry is a
-- distinct moment. So there is no unique (user_id, date) constraint here.
--
-- `date` is the **local** calendar day, stored explicitly. `logged_at` is the
-- absolute instant. Deriving the day from the timestamp would misfile entries
-- either side of local midnight (a 20:00 check-in at UTC-5 is stored as the
-- next day in UTC) — the same reason morning_entries and reflections carry
-- their own `date` column.

create table if not exists public.mood_check_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Local calendar day the check-in belongs to.
  date date not null,
  -- Absolute instant the check-in was recorded.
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

-- Every read is scoped to the owner; the dashboard and trend queries filter by
-- user + day, newest first.
create index if not exists mood_check_ins_user_idx on public.mood_check_ins (user_id);
create index if not exists mood_check_ins_user_date_idx
  on public.mood_check_ins (user_id, date desc);

alter table public.mood_check_ins enable row level security;
drop policy if exists "mood_check_ins_owner" on public.mood_check_ins;
create policy "mood_check_ins_owner" on public.mood_check_ins
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
