-- ============================================================================
-- Migration 0069 — a task's section within its list
--
-- ── tasks.section ───────────────────────────────────────────────────────────
-- Tasks' categories are their lists now (the audit's item 12, option A): the
-- built-ins are starter lists, renamed, recoloured, reordered or archived on
-- the account (`profiles.custom_categories`, where your own lists already
-- live), and a list may have sections — headings in its order. This is the
-- heading a task sits under, by name; none, or one the list no longer has,
-- reads as no section.
--
-- Additive. Idempotent. Nullable, so every task reads as it did, and a client
-- that never names the column (any before this one, and this one for a task in
-- no section) keeps syncing.
-- ============================================================================

alter table public.tasks add column if not exists section text;

comment on column public.tasks.section is
  'The section of its list the task sits under, by name (migration 0069).';

notify pgrst, 'reload schema';
