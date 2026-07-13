import { PRIORITY_BY_ID, type TaskSortKey } from '@/constants/tasks';
import type { Task, TaskCategory } from '@/types';
import { dateRange, dayHeading, todayISO, toISODate } from '@/utils';

/**
 * Pure view logic for the Tasks screen. Given the raw task list plus the active
 * view, category filter and sort key, it returns ready-to-render sections. Kept
 * free of React so it's trivial to reason about and test.
 */

export type TaskView = 'today' | 'upcoming' | 'all';
export type CategoryFilter = TaskCategory | 'all';

export interface TaskSection {
  key: string;
  title: string;
  subtitle?: string;
  accent?: 'danger' | 'accent' | 'muted';
  /** Marks a day section with no tasks (weekly agenda placeholders). */
  empty?: boolean;
  data: Task[];
}

const FAR_FUTURE = '9999-12-31';

function dueAsc(a: Task, b: Task): number {
  const ad = a.dueDate ?? FAR_FUTURE;
  const bd = b.dueDate ?? FAR_FUTURE;
  return ad < bd ? -1 : ad > bd ? 1 : 0;
}

function priorityAsc(a: Task, b: Task): number {
  return PRIORITY_BY_ID[a.priority].weight - PRIORITY_BY_ID[b.priority].weight;
}

export function makeComparator(sort: TaskSortKey): (a: Task, b: Task) => number {
  return (a, b) => {
    switch (sort) {
      case 'priority':
        return priorityAsc(a, b) || dueAsc(a, b);
      case 'created':
        return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
      case 'due':
      default:
        return dueAsc(a, b) || priorityAsc(a, b);
    }
  };
}

function matchesCategory(task: Task, filter: CategoryFilter): boolean {
  return filter === 'all' || task.category === filter;
}

function completedOnDate(task: Task, date: string): boolean {
  return !!task.completed && !!task.completedAt && toISODate(new Date(task.completedAt)) === date;
}

export function buildSections(
  tasks: Task[],
  view: TaskView,
  filter: CategoryFilter,
  sort: TaskSortKey,
): TaskSection[] {
  const today = todayISO();
  const cmp = makeComparator(sort);
  const scoped = tasks.filter((t) => matchesCategory(t, filter));
  const open = scoped.filter((t) => !t.completed);

  const overdue = open.filter((t) => t.dueDate && t.dueDate < today).sort(cmp);

  if (view === 'today') {
    const dueToday = open.filter((t) => t.dueDate === today).sort(cmp);
    const anytime = open.filter((t) => !t.dueDate).sort(cmp);
    const done = scoped
      .filter((t) => completedOnDate(t, today))
      .sort((a, b) => (a.completedAt! < b.completedAt! ? 1 : -1));

    const sections: TaskSection[] = [];
    if (overdue.length) {
      sections.push({
        key: 'overdue',
        title: 'Overdue',
        subtitle: `${overdue.length}`,
        accent: 'danger',
        data: overdue,
      });
    }
    sections.push({ key: 'today', title: 'Today', subtitle: `${dueToday.length}`, data: dueToday });
    if (anytime.length) {
      sections.push({
        key: 'anytime',
        title: 'Anytime',
        subtitle: `${anytime.length}`,
        accent: 'muted',
        data: anytime,
      });
    }
    if (done.length) {
      sections.push({
        key: 'done',
        title: 'Completed',
        subtitle: `${done.length}`,
        accent: 'muted',
        data: done,
      });
    }
    return sections;
  }

  if (view === 'upcoming') {
    const future = open.filter((t) => t.dueDate && t.dueDate > today).sort(dueAsc);
    const byDay = new Map<string, Task[]>();
    for (const task of future) {
      const list = byDay.get(task.dueDate!) ?? [];
      list.push(task);
      byDay.set(task.dueDate!, list);
    }

    const sections: TaskSection[] = [];
    if (overdue.length) {
      sections.push({
        key: 'overdue',
        title: 'Overdue',
        subtitle: `${overdue.length}`,
        accent: 'danger',
        data: overdue,
      });
    }
    for (const [date, list] of byDay) {
      sections.push({ key: date, title: dayHeading(date), data: [...list].sort(cmp) });
    }
    return sections;
  }

  // All — everything in one list, grouped by status
  const sections: TaskSection[] = [];
  if (overdue.length) {
    sections.push({
      key: 'overdue',
      title: 'Overdue',
      subtitle: `${overdue.length}`,
      accent: 'danger',
      data: overdue,
    });
  }
  const dueToday = open.filter((t) => t.dueDate === today).sort(cmp);
  if (dueToday.length) {
    sections.push({ key: 'today', title: 'Today', subtitle: `${dueToday.length}`, data: dueToday });
  }
  const upcoming = open.filter((t) => t.dueDate && t.dueDate > today).sort(dueAsc);
  if (upcoming.length) {
    sections.push({
      key: 'upcoming',
      title: 'Upcoming',
      subtitle: `${upcoming.length}`,
      accent: 'muted',
      data: upcoming,
    });
  }
  const anytime = open.filter((t) => !t.dueDate).sort(cmp);
  if (anytime.length) {
    sections.push({
      key: 'anytime',
      title: 'Anytime',
      subtitle: `${anytime.length}`,
      accent: 'muted',
      data: anytime,
    });
  }
  const done = scoped
    .filter((t) => t.completed)
    .sort((a, b) =>
      a.completedAt && b.completedAt ? (a.completedAt < b.completedAt ? 1 : -1) : 0,
    );
  if (done.length) {
    sections.push({
      key: 'done',
      title: 'Completed',
      subtitle: `${done.length}`,
      accent: 'muted',
      data: done.slice(0, 50),
    });
  }
  return sections;
}
