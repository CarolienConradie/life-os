import { TASK_CATEGORIES } from '@/constants/tasks';
import type { CustomCategory, Task } from '@/types';
import { unresolvedCategoryLabel } from '@/utils';

/**
 * Tasks' lists (item 12, option A): a task's category is its list. The eight
 * built-ins are starter lists — renamed, recoloured, reordered or archived by
 * an entry with their own id in the account's custom categories — and your own
 * categories are your own lists. Every surface reads a list from here, so a
 * rename shows everywhere at once.
 */

export interface TaskList {
  id: string;
  label: string;
  icon: string;
  color: string;
  builtIn: boolean;
  archived: boolean;
  order: number;
  sections: string[];
}

const BUILT_IN_IDS = new Set(TASK_CATEGORIES.map((c) => c.id as string));

/** Every list, in its order: the built-ins as changed, then your own. */
export function taskLists(custom: CustomCategory[]): TaskList[] {
  const changed = new Map(custom.map((c) => [c.id, c]));
  const builtIns = TASK_CATEGORIES.map((b, i): TaskList => {
    const c = changed.get(b.id);
    return {
      id: b.id,
      label: c?.label ?? b.label,
      icon: c?.icon ?? b.icon,
      color: c?.color ?? b.color,
      builtIn: true,
      archived: !!c?.archived,
      order: c?.order ?? i,
      sections: c?.sections ?? [],
    };
  });
  const own = custom
    .filter((c) => !BUILT_IN_IDS.has(c.id))
    .map((c, i): TaskList => ({
      id: c.id,
      label: c.label,
      icon: c.icon,
      color: c.color,
      builtIn: false,
      archived: !!c.archived,
      order: c.order ?? TASK_CATEGORIES.length + i,
      sections: c.sections ?? [],
    }));
  return [...builtIns, ...own].sort((a, b) => a.order - b.order);
}

/** A task's list, or — for an id no list has (a list removed on another
 *  device) — a stand-in that says so. */
export function resolveList(id: string, lists: TaskList[], fallbackColor: string): TaskList {
  return (
    lists.find((l) => l.id === id) ?? {
      id,
      label: unresolvedCategoryLabel(id),
      icon: 'ellipse-outline',
      color: fallbackColor,
      builtIn: false,
      archived: false,
      order: Number.MAX_SAFE_INTEGER,
      sections: [],
    }
  );
}

/** A list's open tasks under its sections, in its sections' order; those in no
 *  section (or one since removed) first. */
export function bySection(
  tasks: Task[],
  list: TaskList,
): { section: string | null; tasks: Task[] }[] {
  const known = new Set(list.sections);
  const groups: { section: string | null; tasks: Task[] }[] = [
    { section: null, tasks: tasks.filter((t) => !t.section || !known.has(t.section)) },
    ...list.sections.map((section) => ({
      section,
      tasks: tasks.filter((t) => t.section === section),
    })),
  ];
  return groups.filter(
    (g) => g.section !== null || g.tasks.length > 0 || list.sections.length === 0,
  );
}
