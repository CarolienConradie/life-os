-- ============================================================================
-- Migration 0073 — health_days, health_keys
--
-- What Apple Health knew about a day: sleep, steps, heart rate. A web app
-- cannot read Apple Health, so an app on the phone sends it to the
-- `health-in` Edge Function (docs/health.md), which writes here.
--
-- ── One row per day, metrics in one column ─────────────────────────────────
-- A metric is a name and a number, and which of them exist depends on the
-- watch. A column each would be a migration for every one and mostly null.
-- The names are fixed in code (HealthMetric in src/types/index.ts).
--
-- ── How a second sending of the same day merges ────────────────────────────
-- The phone sends a day more than once, and sometimes only part of it.
--   • sums   (steps, minutes)      the larger stands: a day's total never falls
--   • latest (heart rate, weight)  the newer replaces the older
--   • sleep                        replaced together, by a night at least as long
--   • workouts                     one of each id, the newer copy
-- So a part-day can arrive in any order without lowering what was known. What
-- it cannot do is correct a figure downwards: for that the days are deleted
-- and sent again, which Settings offers.
--
-- ── The key ────────────────────────────────────────────────────────────────
-- The sending app has no LifeOS session. It carries a key that can add health
-- days to one account and read nothing. Only its hash is kept, so the key is
-- shown once, when made. Making another replaces it.
--
-- Idempotent.
-- ============================================================================

create table if not exists public.health_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The local calendar day. A night belongs to the day it ended on.
  date date not null,
  metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics) = 'object'),
  workouts jsonb not null default '[]'::jsonb check (jsonb_typeof(workouts) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date)
);

drop trigger if exists set_updated_at on public.health_days;
create trigger set_updated_at before update on public.health_days
for each row execute function public.touch_updated_at();

alter table public.health_days enable row level security;
drop policy if exists "health_days_owner" on public.health_days;
create policy "health_days_owner" on public.health_days
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.health_days to authenticated, service_role;
revoke all on public.health_days from anon;

create table if not exists public.health_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  -- When health data last arrived with this key.
  last_used_at timestamptz,
  -- Names the last sending of metrics carried that LifeOS has no use for yet.
  skipped text[] not null default '{}'
);

alter table public.health_keys enable row level security;
drop policy if exists "health_keys_owner" on public.health_keys;
create policy "health_keys_owner" on public.health_keys
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.health_keys to authenticated, service_role;
revoke all on public.health_keys from anon;

-- Two random uuids: 244 bits, and nothing but hex after the prefix, so a phone
-- keyboard's capitals are the only thing that can go wrong (the function
-- lower-cases what it is given).
create or replace function public.create_health_key()
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_key text := 'lifeos_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into public.health_keys (user_id, key_hash)
  values (auth.uid(), encode(sha256(convert_to(v_key, 'UTF8')), 'hex'))
  on conflict (user_id) do update
    set key_hash = excluded.key_hash, created_at = now(), last_used_at = null, skipped = '{}';
  return v_key;
end;
$$;

-- p_days: [{ date, sums: {}, latest: {}, sleep: {}, workouts: [] }, …]
-- p_skipped: null from a sending of workouts alone, which leaves it as it was.
create or replace function public.record_health_days(p_user uuid, p_days jsonb, p_skipped text[])
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_day jsonb;
  v_sums jsonb;
  v_latest jsonb;
  v_sleep jsonb;
  v_workouts jsonb;
begin
  for v_day in select value from jsonb_array_elements(p_days) loop
    v_sums := coalesce(v_day -> 'sums', '{}'::jsonb);
    v_latest := coalesce(v_day -> 'latest', '{}'::jsonb);
    v_sleep := coalesce(v_day -> 'sleep', '{}'::jsonb);
    v_workouts := coalesce(v_day -> 'workouts', '[]'::jsonb);

    insert into public.health_days as d (user_id, date, metrics, workouts)
    values (p_user, (v_day ->> 'date')::date, v_latest || v_sums || v_sleep, v_workouts)
    on conflict (user_id, date) do update
      set metrics = d.metrics
            || v_latest
            || (
              select coalesce(jsonb_object_agg(s.key, greatest(s.value::numeric, (d.metrics ->> s.key)::numeric)), '{}'::jsonb)
                from jsonb_each_text(v_sums) as s
            )
            || case
                 when coalesce((v_sleep ->> 'asleep')::numeric, 0) >= coalesce((d.metrics ->> 'asleep')::numeric, 0)
                 then v_sleep
                 else '{}'::jsonb
               end,
          workouts = v_workouts || (
            select coalesce(jsonb_agg(old.value), '[]'::jsonb)
              from jsonb_array_elements(d.workouts) as old
             where not exists (
               select 1 from jsonb_array_elements(v_workouts) as new
                where new.value ->> 'id' = old.value ->> 'id'
             )
          );
  end loop;

  update public.health_keys
     set last_used_at = now(), skipped = coalesce(p_skipped, skipped)
   where user_id = p_user;
end;
$$;

revoke all on function public.create_health_key() from public, anon;
grant execute on function public.create_health_key() to authenticated;
revoke all on function public.record_health_days(uuid, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.record_health_days(uuid, jsonb, text[]) to service_role;

-- Realtime, so Today fills in while it is open (see 0047 for the identity).
alter table public.health_days replica identity full;

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'health_days'
  ) then
    execute 'alter publication supabase_realtime add table public.health_days';
  end if;
end $$;
