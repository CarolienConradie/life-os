-- ============================================================================
-- Migration 0070 — saved task views on the account
--
-- ── profiles.task_views ─────────────────────────────────────────────────────
-- { "views": [{ "id", "name", "view", "sort", "category", "tag"? }],
--   "updatedAt": timestamptz }
--
-- A view saved on the Tasks tab — a view, a sort, a list, a tag — lived on the
-- device it was saved on: saved on the laptop, it wasn't on the phone. It moves
-- to the account, the newer copy winning at sign-in, as reminder preferences
-- do (0058). A search is never part of one.
--
-- Additive. Idempotent. A client that never names the column (any before this
-- one) keeps syncing its profile; one that saves a view needs it.
-- ============================================================================

alter table public.profiles add column if not exists task_views jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_task_views_object') then
    alter table public.profiles
      add constraint profiles_task_views_object
      check (task_views is null or jsonb_typeof(task_views) = 'object');
  end if;
end;
$$;

comment on column public.profiles.task_views is
  'Saved Tasks-tab views: {views: [{id, name, view, sort, category, tag?}], updatedAt} (migration 0070).';

notify pgrst, 'reload schema';
