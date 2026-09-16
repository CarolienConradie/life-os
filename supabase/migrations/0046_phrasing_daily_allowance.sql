-- ============================================================================
-- 0046 — a daily allowance for plain-language summaries
--
-- One Gemini key serves every account, and sign-up is open. Without a limit a
-- single account can spend the whole free-tier quota — or, with billing on,
-- the owner's money. The `phrase-findings` function counts each request here
-- before calling Gemini and refuses once a user's allowance for the day is
-- used up.
--
-- Only the function may touch this. The table has row-level security and no
-- policies, and the counting function is executable by `service_role` alone,
-- so a signed-in user can neither reset their own count nor spend someone
-- else's by passing another user's id.
--
-- Safe to run more than once.
-- ============================================================================

create table if not exists public.phrasing_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  requests int not null default 0,
  primary key (user_id, day)
);

alter table public.phrasing_usage enable row level security;
revoke all on public.phrasing_usage from anon, authenticated;

-- Count one request for today and say whether it is within the limit.
create or replace function public.claim_phrasing_request(p_user_id uuid, p_limit int)
returns boolean
language sql
security definer
set search_path = ''
as $$
  insert into public.phrasing_usage as u (user_id, day, requests)
  values (p_user_id, current_date, 1)
  on conflict (user_id, day) do update set requests = u.requests + 1
  returning requests <= p_limit;
$$;

revoke all on function public.claim_phrasing_request(uuid, int) from public, anon, authenticated;
grant execute on function public.claim_phrasing_request(uuid, int) to service_role;
