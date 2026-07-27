-- 0024_mood_levels_and_journal.sql
--
-- 1. mood_check_ins.emotion_levels — per-emotion intensity (1–5), keyed by the
--    emotion name: {"anxious": 4, "hopeful": 2}. The existing `emotions` array
--    stays (the selected keys); this adds the "how strongly" dimension for
--    analytics. The old `action` column is left in place but no longer written —
--    the "what will you do" step was removed from the mood flow.
--
-- 2. journal_entries — a new, free-form writing surface, distinct from mood
--    (structured check-ins) and from the evening reflection (guided prompts).
--    One row per entry, append-style (a user can journal several times a day),
--    so no unique (user_id, date) constraint.
--
-- Both idempotent.

alter table public.mood_check_ins
  add column if not exists emotion_levels jsonb not null default '{}'::jsonb;

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Local calendar day the entry belongs to (same rationale as mood_check_ins).
  date date not null,
  title text,
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists journal_entries_user_idx on public.journal_entries (user_id);
create index if not exists journal_entries_user_date_idx
  on public.journal_entries (user_id, date desc);

alter table public.journal_entries enable row level security;
drop policy if exists "journal_entries_owner" on public.journal_entries;
create policy "journal_entries_owner" on public.journal_entries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
