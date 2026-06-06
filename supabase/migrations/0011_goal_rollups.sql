-- ============================================================================
-- Migration 0011 — Goal rollups (Phase 2)
--
--   • goals.parent_goal_id — the higher-horizon goal this one rolls up into
--     (week → month → quarter → year → vision). Self-referencing FK; ON DELETE
--     SET NULL so deleting a parent orphans its children rather than cascading.
--
-- Powers rolled-up progress: a parent goal reflects the sub-goals feeding it.
--
-- Safe to run repeatedly. Requires migration 0008 (goals) first.
-- ============================================================================

alter table public.goals add column if not exists parent_goal_id uuid;

-- Self-FK (added separately so re-runs don't duplicate the constraint).
do $$
begin
  if not exists (
    select 1 from information_schema.table_constraints
    where constraint_name = 'goals_parent_goal_id_fkey' and table_name = 'goals'
  ) then
    alter table public.goals
      add constraint goals_parent_goal_id_fkey
      foreign key (parent_goal_id) references public.goals (id) on delete set null;
  end if;
end $$;

create index if not exists goals_parent_idx on public.goals (parent_goal_id);
