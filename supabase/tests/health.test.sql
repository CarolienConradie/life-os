-- How a second sending of a day merges, and what a health key is. See
-- migration 0073. Run with scripts/db-test.sh (CI: .github/workflows/db.yml).
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email, aud, role, instance_id) values
  ('66666666-6666-4666-8666-666666666666', 'd@health.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('77777777-7777-4777-8777-777777777777', 'e@health.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
insert into public.profiles (id, email) values
  ('66666666-6666-4666-8666-666666666666', 'd@health.test'),
  ('77777777-7777-4777-8777-777777777777', 'e@health.test');

create function pg_temp.day() returns public.health_days language sql as
  $$ select * from public.health_days where user_id = '66666666-6666-4666-8666-666666666666' and date = '2026-12-31' $$;

-- ── The key ──
set local role authenticated;
set local request.jwt.claims to '{"sub":"66666666-6666-4666-8666-666666666666","role":"authenticated"}';
create temp table made as select public.create_health_key() as key;
select matches((select key from made), '^lifeos_[0-9a-f]{64}$', 'a key is a prefix and 64 hex digits');
select is((select key_hash from public.health_keys), (select encode(sha256(convert_to(key, 'UTF8')), 'hex') from made),
  'only its hash is kept');
select isnt(public.create_health_key(), (select key from made), 'making another gives a different key');
select is((select count(*)::int from public.health_keys), 1, 'and replaces the first');
reset role;

-- ── Merging ──
set local role service_role;
select public.record_health_days('66666666-6666-4666-8666-666666666666', '[{"date":"2026-12-31",
  "sums":{"steps":4000},"latest":{"weight":70,"restingHeartRate":58},
  "sleep":{"asleep":430,"deep":60,"bedtime":-70},
  "workouts":[{"id":"a","name":"Walk","start":"08:00","minutes":20}]}]', '{}');
select is((pg_temp.day()).metrics, '{"steps":4000,"weight":70,"restingHeartRate":58,"asleep":430,"deep":60,"bedtime":-70}'::jsonb,
  'a first sending is stored as it came');

select public.record_health_days('66666666-6666-4666-8666-666666666666', '[{"date":"2026-12-31",
  "sums":{"steps":9000,"flights":3},"latest":{"weight":69.5},
  "workouts":[{"id":"a","name":"Walk","start":"08:00","minutes":25},{"id":"b","name":"Yoga","start":"18:00","minutes":40}]}]', '{}');
select is((pg_temp.day()).metrics ->> 'steps', '9000', 'a larger total replaces a smaller one');
select is((pg_temp.day()).metrics ->> 'weight', '69.5', 'the newer weight replaces the older');
select is((pg_temp.day()).metrics ->> 'asleep', '430', 'a sending without sleep leaves the night alone');
select is((select string_agg(w ->> 'id' || (w ->> 'minutes'), ',' order by w ->> 'id') from jsonb_array_elements((pg_temp.day()).workouts) w),
  'a25,b40', 'a workout sent twice is there once, as last sent');

select public.record_health_days('66666666-6666-4666-8666-666666666666', '[{"date":"2026-12-31",
  "sums":{"steps":200},"sleep":{"asleep":90,"bedtime":120}}]', '{dietary_water}');
select is((pg_temp.day()).metrics ->> 'steps', '9000', 'part of a day cannot lower its total');
select is((pg_temp.day()).metrics ->> 'bedtime', '-70', 'part of a night cannot replace the whole one');

select is((select last_used_at is not null and skipped = '{dietary_water}' from public.health_keys
  where user_id = '66666666-6666-4666-8666-666666666666'), true, 'a sending is noted on the key');
select public.record_health_days('66666666-6666-4666-8666-666666666666', '[]', null);
select is((select skipped from public.health_keys where user_id = '66666666-6666-4666-8666-666666666666'), '{dietary_water}',
  'a sending of workouts alone keeps what the last metrics said');
select is((select count(*)::int from public.health_days where user_id = '77777777-7777-4777-8777-777777777777'), 0,
  'and reaches no other account');
reset role;

select * from finish();
rollback;
