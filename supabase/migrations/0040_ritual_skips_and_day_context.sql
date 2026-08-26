-- ============================================================================
-- Migration 0040 — ritual_skips + day_context
--
-- Two slices that were device-local only (AsyncStorage, no table, no sync).
-- Both are research variables, and both were unrecoverable on device loss.
--
-- ── ritual_skips ────────────────────────────────────────────────────────────
-- The missingness log. A day with no morning entry is ambiguous: it might mean
-- "declined" or "never opened the app", and those are different observations.
-- Missingness here is emphatically not random — the days a reflection gets
-- skipped are disproportionately the hard ones — so the distinction has to
-- survive, and it has to survive across devices.
--
-- ── day_context ─────────────────────────────────────────────────────────────
-- The minimal contextual layer: illness, travel, a deadline, a social event, a
-- conflict, a holiday, an unusually good day. Unusual days distort any
-- within-person analysis, and without a marker they look like unexplained
-- variance. `kind` is a small closed set plus 'other'; `note` carries the
-- detail. Deliberately not an event system — one row, one day, one tag.
--
-- The client's existing `DayEvent` (free-text title, no kind) maps onto this
-- with `kind = 'other'` and the title as the note.
--
-- Idempotent.
-- ============================================================================

create table if not exists public.ritual_skips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Local calendar day the skip applies to.
  date date not null,
  ritual text not null check (ritual in ('morning', 'evening')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date, ritual)
);
create index if not exists ritual_skips_user_idx on public.ritual_skips (user_id);
create index if not exists ritual_skips_user_date_idx on public.ritual_skips (user_id, date desc);

create table if not exists public.day_context (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  kind text not null default 'other'
    check (kind in (
      'illness', 'travel', 'deadline', 'social', 'conflict', 'holiday',
      'good_event', 'other'
    )),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists day_context_user_idx on public.day_context (user_id);
create index if not exists day_context_user_date_idx on public.day_context (user_id, date desc);

-- Several context tags per day are legitimate (ill *and* travelling), so there
-- is no unique key here — unlike ritual_skips, where a day/ritual pair is
-- either skipped or not.

do $$
declare t text;
begin
  foreach t in array array['ritual_skips','day_context'] loop
    execute format(
      'drop trigger if exists set_updated_at on public.%I;
       create trigger set_updated_at before update on public.%I
       for each row execute function public.touch_updated_at();', t, t);
  end loop;
end $$;

alter table public.ritual_skips enable row level security;
alter table public.day_context enable row level security;

do $$
declare t text;
begin
  foreach t in array array['ritual_skips','day_context'] loop
    execute format('drop policy if exists "%s_owner" on public.%I;', t, t);
    execute format(
      'create policy "%s_owner" on public.%I
         for all using (auth.uid() = user_id) with check (auth.uid() = user_id);',
      t, t);
  end loop;
end $$;
