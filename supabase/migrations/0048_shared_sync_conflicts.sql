-- ============================================================================
-- 0048 — conflicts the other device can see
--
-- `conflictLog` records an edit that last-write-wins discarded, and it is local
-- to the device that lost. That is the right default and it has one hole: the
-- device that *won* never learns anything was overwritten. If the phone's
-- Monday edit loses to the laptop's Thursday edit, only the phone can offer it
-- back — and the phone is the one device whose user already knows what they
-- typed.
--
-- This table is the broadcast. The losing device writes a row; every other
-- device reads it and can restore the version it never saw.
--
-- ── What is deliberately not stored ────────────────────────────────────────
--
-- The winning row. It is simply the current row in its own table, which any
-- device can already read — a snapshot here would duplicate it and then go
-- stale the moment anything edits the record again. A reader renders the
-- conflict as "the live record, against `losing_patch`". The losing device
-- keeps its own snapshot locally, because it needs one offline.
--
-- ── Dedupe ─────────────────────────────────────────────────────────────────
--
-- A refused write is retried on the backoff schedule and loses again each
-- time. `(user_id, entity, record_id, losing_edited_at)` is the natural key of
-- the *event*, so a retry upserts onto the same row rather than filling the
-- table with copies of one conflict.
--
-- ── Privacy ────────────────────────────────────────────────────────────────
--
-- `losing_patch` holds what the user typed — a task title, a description. That
-- is not a new exposure: the same text is already in the record's own table,
-- under the same row-level security, and a conflict is only possible for an
-- account that syncs at all. It is still the user's writing, so the table is
-- owner-scoped like every other, closed to anon entirely, and cascades on
-- account deletion.
--
-- Safe to run more than once.
-- ============================================================================

create table if not exists public.sync_conflicts (
  -- The id the losing device generated, so the row it reads back is the row it
  -- wrote and the two do not have to be reconciled.
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  entity text not null,
  record_id text not null,
  -- The edit that lost, in domain shape — the same shape `store.update` takes,
  -- so a restore on any device replays it without a second mapping.
  losing_patch jsonb not null,
  losing_edited_at timestamptz not null,
  -- What the comparison turned on. Kept because it is the reason this row
  -- exists, and because the live record's `updated_at` has moved on by the time
  -- anyone reads this.
  winning_updated_at timestamptz not null,
  detected_at timestamptz not null default now(),
  -- Set when someone restored or dismissed it, on whichever device did so.
  resolved_at timestamptz,
  unique (user_id, entity, record_id, losing_edited_at)
);

create index if not exists sync_conflicts_open_idx
  on public.sync_conflicts (user_id, detected_at desc)
  where resolved_at is null;

alter table public.sync_conflicts enable row level security;

drop policy if exists "sync_conflicts_owner" on public.sync_conflicts;
create policy "sync_conflicts_owner" on public.sync_conflicts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.sync_conflicts to authenticated;
revoke all on public.sync_conflicts from anon;

-- Realtime, so the other device learns promptly rather than on its next load.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sync_conflicts'
  ) then
    alter publication supabase_realtime add table public.sync_conflicts;
  end if;
  -- A DELETE only carries the owner column with the full old row, which the
  -- realtime server needs to apply RLS and the client's user_id filter.
  alter table public.sync_conflicts replica identity full;
end $$;

-- ── Garbage collection ─────────────────────────────────────────────────────
--
-- Unlike the local log, this one has no "newest 50" to fall out of. A resolved
-- conflict is history nobody reads, so it is swept after 90 days; an unresolved
-- one is kept however old, because it still holds the only copy of an edit the
-- user has not decided about. Callable by its owner, and scoped to them — the
-- app runs it on load, so there is nothing to schedule.
create or replace function public.prune_sync_conflicts()
returns integer
language sql
security invoker
set search_path = ''
as $$
  with gone as (
    delete from public.sync_conflicts
     where user_id = (select auth.uid())
       and resolved_at is not null
       and resolved_at < now() - interval '90 days'
    returning 1
  )
  select count(*)::int from gone;
$$;

revoke all on function public.prune_sync_conflicts() from public, anon;
grant execute on function public.prune_sync_conflicts() to authenticated;
