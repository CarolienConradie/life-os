-- The updated_at trigger keeps the time an edit was made, so the conditional
-- write (updateIfNotStale) compares edit times, not arrival times. See
-- migration 0072. Run with scripts/db-test.sh (CI: .github/workflows/db.yml).
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email, aud, role, instance_id) values ('33333333-3333-4333-8333-333333333333', 'c@stamp.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
insert into public.profiles (id, email) values ('33333333-3333-4333-8333-333333333333', 'c@stamp.test');
insert into public.tasks (id, user_id, title, updated_at) values
  ('44444444-4444-4444-8444-444444444444', '33333333-3333-4333-8333-333333333333', 'first', '2026-09-07T09:00:00Z'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'first', '2026-09-11T08:00:00Z');

-- The laptop's Thursday edit reaches the server on Friday at noon.
update public.tasks set title = 'laptop', updated_at = '2026-09-10T15:00:00Z'
  where id = '44444444-4444-4444-8444-444444444444' and updated_at <= '2026-09-10T15:00:00Z';
select is((select updated_at from public.tasks where id = '44444444-4444-4444-8444-444444444444'), '2026-09-10T15:00:00Z'::timestamptz,
  'an edit keeps the time it was made, not the time it arrived');

-- The phone's Friday-morning edit arrives after it, and is still the later edit.
update public.tasks set title = 'phone', updated_at = '2026-09-11T08:00:00Z'
  where id = '44444444-4444-4444-8444-444444444444' and updated_at <= '2026-09-11T08:00:00Z';
select is((select title from public.tasks where id = '44444444-4444-4444-8444-444444444444'), 'phone',
  'a later edit made offline still wins when it syncs after an earlier one');
select is((select updated_at from public.tasks where id = '44444444-4444-4444-8444-444444444444'), '2026-09-11T08:00:00Z'::timestamptz,
  'the row carries the winning edit''s time');

-- The laptop's Thursday edit, sent again, is refused: the row is newer.
update public.tasks set title = 'laptop again', updated_at = '2026-09-10T15:00:00Z'
  where id = '44444444-4444-4444-8444-444444444444' and updated_at <= '2026-09-10T15:00:00Z';
select is((select title from public.tasks where id = '44444444-4444-4444-8444-444444444444'), 'phone',
  'an older edit is still refused');

-- A write that sets no time gets the clock.
update public.tasks set title = 'by hand' where id = '44444444-4444-4444-8444-444444444444';
select is((select updated_at from public.tasks where id = '44444444-4444-4444-8444-444444444444'), now(),
  'a write that sets no time gets the server''s clock');

-- A write without the condition can't move a row back in time.
update public.tasks set title = 'old', updated_at = '2026-09-10T15:00:00Z' where id = '55555555-5555-4555-8555-555555555555';
select is((select updated_at from public.tasks where id = '55555555-5555-4555-8555-555555555555'), now(),
  'a time older than the row''s is replaced by the clock');

select * from finish();
rollback;
