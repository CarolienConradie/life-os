-- ============================================================================
-- Migration 0007 — Reflection system integration
--
-- Restructures `reflections` to the morning-review + evening model:
--   • intention_lived (yes/partly/no) — "did you live your intention?"
--   • went_well / challenged / learned — the three evening prompts
--   • note (freeform) — carried over from the old `body`
--
-- Drops the legacy prompt/gratitude/highlight/intention columns (morning
-- gratitude/affirmation/intention now live in `morning_entries`).
--
-- Safe to run on a fresh database too.
-- ============================================================================

alter table public.reflections add column if not exists intention_lived text;
alter table public.reflections add column if not exists went_well text not null default '';
alter table public.reflections add column if not exists challenged text not null default '';
alter table public.reflections add column if not exists learned text not null default '';
alter table public.reflections add column if not exists note text;

-- Preserve any freeform text from the old layout.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reflections' and column_name = 'body'
  ) then
    update public.reflections set note = body where note is null and body is not null;
  end if;
end $$;

alter table public.reflections drop column if exists prompt;
alter table public.reflections drop column if exists gratitude;
alter table public.reflections drop column if exists highlight;
alter table public.reflections drop column if exists intention;
alter table public.reflections drop column if exists body;

alter table public.reflections drop constraint if exists reflections_intention_lived_check;
alter table public.reflections add constraint reflections_intention_lived_check
  check (intention_lived is null or intention_lived in ('yes','partly','no'));
