import type { CoreValue, Goal, Habit, Task } from '@/types';

/**
 * The alignment map — a top-down picture of how the life-design hierarchy hangs
 * together: Values → Goals → sub-goals → the Habits & Tasks doing the work. Its
 * real job is to expose the *broken* links — values with no goals, goals tied to
 * no value, habits and tasks connected to nothing — so coherence is visible at a
 * glance. Pure and deterministic, so it's straightforward to unit-test.
 */

export interface MapHabitRef {
  id: string;
  name: string;
  icon: string;
  color: string;
}

export interface MapTaskRef {
  id: string;
  title: string;
  completed: boolean;
}

export interface MapGoalNode {
  goal: Goal;
  /** Nesting depth within its value group (0 = rollup root). */
  depth: number;
  children: MapGoalNode[];
  habits: MapHabitRef[];
  tasks: MapTaskRef[];
}

export interface MapValueGroup {
  /** null = the "not tied to a value" group. */
  value: CoreValue | null;
  goals: MapGoalNode[];
  /** Total goals in this group, including nested sub-goals. */
  goalCount: number;
}

export interface AlignmentCoherence {
  totalValues: number;
  valuesWithGoals: number;
  totalGoals: number; // active
  goalsWithValue: number;
  totalHabits: number; // non-archived
  habitsLinked: number;
  totalTasks: number; // open
  tasksLinked: number;
  /** Mean of whichever link ratios apply, 0–1. */
  score: number;
}

export interface AlignmentMap {
  /** One per value, in priority order; empty groups are kept to surface gaps. */
  groups: MapValueGroup[];
  /** Rollup roots whose root goal has no (valid) value. */
  unaligned: MapGoalNode[];
  looseHabits: MapHabitRef[];
  looseTasks: MapTaskRef[];
  coherence: AlignmentCoherence;
}

// Horizons longest → shortest, inlined to avoid a utils→constants dependency.
const HORIZON_RANK: Record<string, number> = { vision: 0, year: 1, quarter: 2, month: 3, week: 4 };
const byHorizon = (a: Goal, b: Goal) =>
  (HORIZON_RANK[a.horizon] ?? 9) - (HORIZON_RANK[b.horizon] ?? 9);

export function buildAlignmentMap(input: {
  values: CoreValue[];
  goals: Goal[];
  habits: Habit[];
  tasks: Task[];
}): AlignmentMap {
  const values = input.values;
  const active = input.goals.filter((g) => g.status === 'active');
  const byId = new Map(active.map((g) => [g.id, g]));
  const habitsById = new Map(input.habits.map((h) => [h.id, h]));
  const tasksById = new Map(input.tasks.map((t) => [t.id, t]));

  const habitRef = (id: string): MapHabitRef | null => {
    const h = habitsById.get(id);
    return h && !h.archived ? { id: h.id, name: h.name, icon: h.icon, color: h.color } : null;
  };
  const taskRef = (id: string): MapTaskRef | null => {
    const t = tasksById.get(id);
    return t ? { id: t.id, title: t.title, completed: t.completed } : null;
  };
  const notNull = <T>(x: T | null): x is T => x != null;

  const childrenOf = (goalId: string) =>
    active.filter((g) => g.parentGoalId === goalId).sort(byHorizon);

  function buildNode(goal: Goal, depth: number, seen: Set<string>): MapGoalNode {
    seen.add(goal.id);
    const children = childrenOf(goal.id)
      .filter((c) => !seen.has(c.id))
      .map((c) => buildNode(c, depth + 1, seen));
    return {
      goal,
      depth,
      children,
      habits: goal.linkedHabitIds.map(habitRef).filter(notNull),
      tasks: goal.linkedTaskIds.map(taskRef).filter(notNull),
    };
  }

  // Rollup roots = active goals with no active parent.
  const roots = active.filter((g) => !g.parentGoalId || !byId.has(g.parentGoalId)).sort(byHorizon);
  const seen = new Set<string>();
  const rootNodes: MapGoalNode[] = [];
  for (const r of roots) if (!seen.has(r.id)) rootNodes.push(buildNode(r, 0, seen));
  // Safety net: surface any goal stranded by a parent cycle as its own root.
  for (const g of active) if (!seen.has(g.id)) rootNodes.push(buildNode(g, 0, seen));

  const countNodes = (n: MapGoalNode): number =>
    1 + n.children.reduce((s, c) => s + countNodes(c), 0);
  const valueIds = new Set(values.map((v) => v.id));

  const groups: MapValueGroup[] = values.map((value) => {
    const goals = rootNodes.filter((n) => n.goal.valueId === value.id);
    return { value, goals, goalCount: goals.reduce((s, n) => s + countNodes(n), 0) };
  });

  const unaligned = rootNodes.filter((n) => !n.goal.valueId || !valueIds.has(n.goal.valueId));

  // Loose threads — work connected to no active goal.
  const linkedHabitIds = new Set(active.flatMap((g) => g.linkedHabitIds));
  const linkedTaskIds = new Set(active.flatMap((g) => g.linkedTaskIds));
  const looseHabits = input.habits
    .filter((h) => !h.archived && !linkedHabitIds.has(h.id))
    .map((h) => ({ id: h.id, name: h.name, icon: h.icon, color: h.color }));
  const openTasks = input.tasks.filter((t) => !t.completed);
  const looseTasks = openTasks
    .filter((t) => !linkedTaskIds.has(t.id))
    .map((t) => ({ id: t.id, title: t.title, completed: t.completed }));

  // Coherence — how much of each layer connects to the next.
  const totalValues = values.length;
  const valuesWithGoals = values.filter((v) => active.some((g) => g.valueId === v.id)).length;
  const totalGoals = active.length;
  const goalsWithValue = active.filter((g) => g.valueId && valueIds.has(g.valueId)).length;
  const totalHabits = input.habits.filter((h) => !h.archived).length;
  const habitsLinked = totalHabits - looseHabits.length;
  const totalTasks = openTasks.length;
  const tasksLinked = totalTasks - looseTasks.length;

  const ratios: number[] = [];
  if (totalValues) ratios.push(valuesWithGoals / totalValues);
  if (totalGoals) ratios.push(goalsWithValue / totalGoals);
  if (totalHabits) ratios.push(habitsLinked / totalHabits);
  if (totalTasks) ratios.push(tasksLinked / totalTasks);
  const score = ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : 0;

  return {
    groups,
    unaligned,
    looseHabits,
    looseTasks,
    coherence: {
      totalValues,
      valuesWithGoals,
      totalGoals,
      goalsWithValue,
      totalHabits,
      habitsLinked,
      totalTasks,
      tasksLinked,
      score,
    },
  };
}

/** Flattens a node forest into pre-ordered rows (each carries its own depth). */
export function flattenNodes(nodes: MapGoalNode[]): MapGoalNode[] {
  const out: MapGoalNode[] = [];
  const walk = (n: MapGoalNode) => {
    out.push(n);
    n.children.forEach(walk);
  };
  nodes.forEach(walk);
  return out;
}
