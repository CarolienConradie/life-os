-- ============================================================================
-- Migration 0060 — the app-icon count travels with each reminder
--
-- A web app can set the number on its icon only while it runs. Left at that,
-- the icon would show last night's "3" until the app was next opened. So the
-- app works out, for each reminder in the plan, how many habits will still be
-- to do on its day (as of the upload), and the push carries it: the first
-- reminder of a morning replaces last night's count. Null when the person has
-- not asked for the badge — it is off by default.
--
-- Additive. Idempotent.
-- ============================================================================

alter table public.push_plan add column if not exists badge int;

create or replace function public.replace_push_plan(p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 300 then
    raise exception 'a plan is an array of at most 300 reminders' using errcode = '22023';
  end if;
  delete from public.push_plan where user_id = auth.uid() and sent_at is null;
  insert into public.push_plan (user_id, id, fire_at, title, body, url, badge)
  select auth.uid(), i ->> 'id', (i ->> 'fire_at')::timestamptz, left(i ->> 'title', 120),
         left(coalesce(i ->> 'body', ''), 240), coalesce(i ->> 'url', '/'),
         case when jsonb_typeof(i -> 'badge') = 'number' then (i ->> 'badge')::int end
  from jsonb_array_elements(p_items) as i
  where (i ->> 'fire_at')::timestamptz > now()
    and (i ->> 'fire_at')::timestamptz < now() + interval '8 days'
  on conflict (user_id, id) do nothing;
end;
$$;
revoke execute on function public.replace_push_plan(jsonb) from public, anon;
grant execute on function public.replace_push_plan(jsonb) to authenticated;

-- The claim now returns the count too. Its result type changes, so it is
-- dropped and made again rather than replaced.
drop function if exists public.claim_due_pushes(int);
create function public.claim_due_pushes(p_limit int default 500)
returns table (
  user_id uuid, id text, title text, body text, url text, fire_at timestamptz, badge int
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_plan as p
  where (p.sent_at is null and p.fire_at < now() - interval '15 minutes')
     or p.sent_at < now() - interval '2 days';
  return query
  update public.push_plan as p
  set sent_at = now()
  from (
    select q.user_id, q.id from public.push_plan as q
    where q.sent_at is null and q.fire_at <= now()
    order by q.fire_at
    limit p_limit
    for update skip locked
  ) as due
  where p.user_id = due.user_id and p.id = due.id
  returning p.user_id, p.id, p.title, p.body, p.url, p.fire_at, p.badge;
end;
$$;
revoke execute on function public.claim_due_pushes(int) from public, anon, authenticated;
grant execute on function public.claim_due_pushes(int) to service_role;

notify pgrst, 'reload schema';
