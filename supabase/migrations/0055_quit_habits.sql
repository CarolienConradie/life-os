-- ============================================================================
-- Migration 0055 — habits you are breaking
--
-- Every habit so far was one to build: done is good, and a due day left blank
-- is a miss. A habit to break — no phone in bed, at most two coffees — reads
-- the other way round, and storing its slips as "completions" would have every
-- reader that counts done days count them as successes.
--
-- ── habits.kind ─────────────────────────────────────────────────────────────
-- 'build' (every habit before this) or 'quit'.
--
-- ── habits.allowance ────────────────────────────────────────────────────────
-- For a quit habit: how many a day are fine. 0 or null means none at all
-- ("no phone in bed"); 2 means a third is over ("at most two coffees").
--
-- ── habits.slip_log ─────────────────────────────────────────────────────────
-- [{ "date": "2026-10-13", "at": "2026-10-13T23:10:00.000Z" }]
-- One entry per slip logged; `at` is null when logged for an earlier day.
--
-- ── What a quit habit cannot know ───────────────────────────────────────────
-- A day with nothing logged reads as clean, and it may be a slip nobody
-- recorded. So every figure is about *recorded* slips — "12 days since a
-- recorded slip" — and quit habits are kept out of the adherence rates and
-- the occurrence export, which are built on "silence is a miss".
--
-- Additive. Idempotent.
-- ============================================================================

alter table public.habits
  add column if not exists kind text not null default 'build';

alter table public.habits
  add column if not exists allowance integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'habits_kind_check') then
    alter table public.habits
      add constraint habits_kind_check check (kind in ('build', 'quit'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'habits_allowance_nonneg') then
    alter table public.habits
      add constraint habits_allowance_nonneg check (allowance is null or allowance >= 0);
  end if;
end $$;

alter table public.habits
  add column if not exists slip_log jsonb not null default '[]'::jsonb;

comment on column public.habits.kind is
  'build (done is good) or quit (a habit being broken; logs slips) — migration 0055.';
comment on column public.habits.allowance is
  'Quit habits: how many a day are fine. 0/null = none (migration 0055).';
comment on column public.habits.slip_log is
  'Quit habits: [{date, at|null}], one entry per slip logged; at is null when '
  'logged for an earlier day (migration 0055).';

notify pgrst, 'reload schema';
