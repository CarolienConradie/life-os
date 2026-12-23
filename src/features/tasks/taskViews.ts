import { PRIORITY_BY_ID, type TaskSortKey } from '@/constants/tasks';
import type { Task, TaskCategory } from '@/types';
import {
  dayHeading,
  doneEntryOn,
  isPlannedOn,
  isTaskOpenOn,
  repeatsEveryDay,
  setAsideEntryOn,
  taskAsOn,
  timeSortKey,
  todayISO,
  toISODate,
} from '@/utils';
import {
  futureOccurrences,
  isRecurring,
  resolveOccurrence,
  type TaskOccurrence,
} from '@/utils/recurrence';

/**
 * Pure view logic for the Tasks screen. Given the raw task list plus the active
 * view, category filter and sort key, it returns ready-to-render sections. Kept
 * free of React so it's trivial to reason about and test.
 */

export type TaskView = 'today' | 'upcoming' | 'all' | 'completed';
export type CategoryFilter = TaskCategory | 'all';

/** A section item can be a whole task or a single occurrence of a recurring task. */
export type SectionItem = Task | TaskOccurrence;

export interface TaskSection {
  key: string;
  title: string;
  subtitle?: string;
  accent?: 'danger' | 'accent' | 'muted';
  /** Marks a day section with no tasks (weekly agenda placeholders). */
  empty?: boolean;
  data: SectionItem[];
}

/** How far ahead (in days) the Upcoming view expands recurring tasks. A uniform
 *  day window — not a per-task count — so every cadence shares one horizon. */
const OCCURRENCE_WINDOW_DAYS = 45;

const FAR_FUTURE = '9999-12-31';

/** Extract the effective date from either a Task or TaskOccurrence. */
function itemDate(item: SectionItem): string {
  if ('task' in item) return item.date;
  return item.dueDate ?? FAR_FUTURE;
}

function dueAsc(a: SectionItem, b: SectionItem): number {
  const ad = itemDate(a);
  const bd = itemDate(b);
  if (ad !== bd) return ad < bd ? -1 : 1;
  // Same day: order by the time set on the task, so a day reads top-to-bottom
  // in the order it will actually happen. Untimed work sorts after timed work —
  // it has no slot to claim. (Date-only ordering left a 9am and a 5pm task in
  // arbitrary order, and disagreed with Up Next.)
  const taskA = 'task' in a ? a.task : a;
  const taskB = 'task' in b ? b.task : b;
  const at = timeSortKey(taskA.dueTime);
  const bt = timeSortKey(taskB.dueTime);
  if (at && bt && at !== bt) return at < bt ? -1 : 1;
  if (at && !bt) return -1;
  if (!at && bt) return 1;
  return 0;
}

function priorityAsc(a: SectionItem, b: SectionItem): number {
  const taskA = 'task' in a ? a.task : a;
  const taskB = 'task' in b ? b.task : b;
  return PRIORITY_BY_ID[taskA.priority].weight - PRIORITY_BY_ID[taskB.priority].weight;
}

/** Hand-ordered position. Never-reordered tasks (undefined) sort last, keeping
 *  their natural order behind anything the user has explicitly placed. */
function manualAsc(a: SectionItem, b: SectionItem): number {
  const taskA = 'task' in a ? a.task : a;
  const taskB = 'task' in b ? b.task : b;
  const ai = taskA.sortIndex ?? Number.MAX_SAFE_INTEGER;
  const bi = taskB.sortIndex ?? Number.MAX_SAFE_INTEGER;
  return ai - bi;
}

export function makeComparator(sort: TaskSortKey): (a: SectionItem, b: SectionItem) => number {
  return (a, b) => {
    switch (sort) {
      case 'manual':
        return manualAsc(a, b) || dueAsc(a, b) || priorityAsc(a, b);
      case 'priority':
        return priorityAsc(a, b) || dueAsc(a, b);
      case 'created': {
        const taskA = 'task' in a ? a.task : a;
        const taskB = 'task' in b ? b.task : b;
        return taskA.createdAt < taskB.createdAt ? 1 : taskA.createdAt > taskB.createdAt ? -1 : 0;
      }
      case 'due':
      default:
        return dueAsc(a, b) || priorityAsc(a, b);
    }
  };
}

function matchesCategory(item: SectionItem, filter: CategoryFilter): boolean {
  const task = 'task' in item ? item.task : item;
  return filter === 'all' || task.category === filter;
}

/** Completed *for* `date` — ticked that day, and not a catch-up on overdue work.
 *  An overdue task ticked today counts for the day it was due (that is where the
 *  Completed list files it), so it does not join today's done section. */
function completedOnDate(task: Task, date: string): boolean {
  if (!task.completed || !task.completedAt) return false;
  if (toISODate(new Date(task.completedAt)) !== date) return false;
  return !task.dueDate || task.dueDate >= date;
}

/** Completion timestamp for either kind of item, used to sort the done list. */
function doneTs(item: SectionItem): string | undefined {
  return 'task' in item ? item.log?.completedAt : (item.completedAt ?? undefined);
}

/** The day a completion belongs to (not necessarily the day it was ticked). */
function doneDay(item: SectionItem): string | undefined {
  if ('task' in item) return item.date;
  if (!item.completedAt) return undefined;
  const completedOn = toISODate(new Date(item.completedAt));
  return item.dueDate && item.dueDate < completedOn ? item.dueDate : completedOn;
}

/**
 * The next day after today a one-off is on your list: its plan or its due
 * date, whichever comes first. Undefined when it has neither ahead.
 */
function upcomingDay(task: Task, today: string): string | undefined {
  return [task.plannedOn, task.dueDate].filter((d): d is string => !!d && d > today).sort()[0];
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

  const overdue: SectionItem[] = open.filter((t) => t.dueDate && t.dueDate < today).sort(cmp);

  // A log of everything finished, grouped under the day it counts for and
  // newest first. One flat list made it impossible to see *when* anything was
  // done; the day headings turn it into a record you can scan.
  //
  // The day attributed is the day the work belonged to, matching History: an
  // occurrence files under its own date, and a one-time task caught up late
  // files under its due date rather than the day it was ticked.
  if (view === 'completed') {
    const oneTime: SectionItem[] = scoped.filter((t) => t.completed && t.completedAt);
    const occurrences: SectionItem[] = scoped.flatMap((t) =>
      isRecurring(t.recurrence)
        ? (t.completionLog ?? [])
            .filter((e) => e.status === 'completed')
            .map((e) => ({
              task: resolveOccurrence(t, e.date),
              date: e.date,
              log: e,
              key: `${t.id}-${e.date}`,
            }))
        : [],
    );
    const byDay = new Map<string, SectionItem[]>();
    for (const item of [...oneTime, ...occurrences]) {
      const day = doneDay(item);
      if (!day) continue;
      const list = byDay.get(day) ?? [];
      list.push(item);
      byDay.set(day, list);
    }
    return [...byDay.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([day, items]) => ({
        key: `done-${day}`,
        title: dayHeading(day),
        subtitle: `${items.length}`,
        accent: 'muted' as const,
        data: items.sort((a, b) => (doneTs(b) ?? '').localeCompare(doneTs(a) ?? '')),
      }));
  }

  if (view === 'today') {
    // `isTaskOpenOn` rather than `!t.completed`: a recurring occurrence that has
    // been skipped, missed or already ticked today is not still waiting, and
    // this view used to list it as though it were — which is precisely where it
    // disagreed with the Today card.
    //
    // Each row reads as its occurrence does (`taskAsOn`): one occurrence moved
    // to 18:00 said 18:00 on the Today card and Up next, and the series' 07:00
    // here.
    //
    // Today is what's due today and what's planned for it (0065) — a plan puts
    // a task on the day without touching its due date. An overdue one stays in
    // Overdue, planned or not.
    const onToday = open
      .filter(
        (t) =>
          (t.dueDate === today || (isPlannedOn(t, today) && !(t.dueDate && t.dueDate < today))) &&
          isTaskOpenOn(t, today),
      )
      .map((t) => taskAsOn(t, today))
      .sort(cmp);
    // This evening apart, as the day reads: what's for after work.
    const evening: SectionItem[] = onToday.filter((t) => t.dueTime === 'evening');
    const dueToday: SectionItem[] = onToday.filter((t) => t.dueTime !== 'evening');
    // Anytime is undated and unplanned — not parked in Someday, and not
    // planned for a day ahead (that one waits in Upcoming).
    const anytime: SectionItem[] = open
      .filter((t) => !t.dueDate && !t.someday && !isPlannedOn(t, today) && !upcomingDay(t, today))
      .sort(cmp);

    // Set aside for today, kept visible in their own section. A skipped day is
    // a decision, and a list that hides it says the day was emptier than it was.
    //
    // `setAsideEntryOn` rather than `isTaskSkippedOn`, and the row is addressed
    // to the entry's own date rather than to today: skipping an occurrence that
    // was already overdue files the skip under *its* date, so asking only about
    // today's log missed it entirely and the task dropped out of every section
    // at once. The row still belongs to today — that is when the decision was
    // made — but it has to point at the occurrence it actually settled, or the
    // skip sheet would open on a date with nothing logged against it.
    const skipped: SectionItem[] = scoped.flatMap((t) => {
      const entry = setAsideEntryOn(t, today);
      if (!entry) return [];
      return [
        {
          task: resolveOccurrence(t, entry.date),
          date: entry.date,
          log: entry,
          key: `${t.id}-${entry.date}`,
        },
      ];
    });
    // One-time tasks completed today, plus repeating ones done today. Without
    // the repeating half, completing one from Today made it vanish (its due
    // date rolls forward, and `completed` stays false) with no confirmation.
    //
    // "Done today" is `doneEntryOn`, the reading the Today card takes: the
    // day's own tick, or a later day ticked ahead today. Asking only about the
    // day's own left a task done ahead in no section here while Today showed
    // it done — the two pages disagreeing about one task.
    const doneOneTime: SectionItem[] = scoped.filter((t) => completedOnDate(t, today));
    const doneRecurring: SectionItem[] = scoped.flatMap((t) => {
      const entry = isRecurring(t.recurrence) ? doneEntryOn(t, today) : undefined;
      if (!entry) return [];
      return [
        {
          task: resolveOccurrence(t, entry.date),
          date: entry.date,
          log: entry,
          key: `${t.id}-${entry.date}`,
          doneToday: true,
        },
      ];
    });
    const done: SectionItem[] = [...doneOneTime, ...doneRecurring].sort((a, b) =>
      (doneTs(b) ?? '').localeCompare(doneTs(a) ?? ''),
    );

    // Still owed, the way Today reads it: a task settled today for an earlier
    // occurrence is not overdue as well.
    const overdueToday = overdue
      .filter((i): i is Task => !('task' in i) && isTaskOpenOn(i, today))
      .map((t) => taskAsOn(t, today));

    const sections: TaskSection[] = [];
    if (overdueToday.length) {
      sections.push({
        key: 'overdue',
        title: 'Overdue',
        subtitle: `${overdueToday.length}`,
        accent: 'danger',
        data: overdueToday,
      });
    }
    // Shown when empty only if the evening is too: "Nothing left for today"
    // above an evening still to do would not be true.
    if (dueToday.length || !evening.length) {
      sections.push({
        key: 'today',
        title: 'Today',
        subtitle: `${dueToday.length}`,
        data: dueToday,
      });
    }
    if (evening.length) {
      sections.push({
        key: 'evening',
        title: 'This evening',
        subtitle: `${evening.length}`,
        data: evening,
      });
    }
    if (skipped.length) {
      sections.push({
        key: 'skipped',
        title: 'Set aside today',
        subtitle: `${skipped.length}`,
        accent: 'muted',
        data: skipped,
      });
    }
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
    // Separate recurring and one-time tasks. A one-off sits on the next day
    // it's on your list: planned for Friday, it's on Friday.
    const oneTime = open.filter((t) => !isRecurring(t.recurrence) && !!upcomingDay(t, today));
    const recurring = open.filter((t) => isRecurring(t.recurrence));

    // Expand recurring tasks into individual occurrences within a shared day
    // window. `futureOccurrences` already yields only dates after today. One
    // decided ahead — done early or skipped — stays on its day as settled, so
    // it can be seen and taken back; a done one used to vanish from here.
    //
    // A daily or weekday repeat shows once, at its next occurrence, plus any
    // later day that differs from the series — decided ahead, or edited. One
    // row per day for 45 days buried everything else in Upcoming.
    const occurrences: TaskOccurrence[] = [];
    for (const task of recurring) {
      // By the rule (0067), not the preset: every 3 days reads "daily" as its
      // nearest preset, and isn't.
      const everyDay = repeatsEveryDay(task);
      futureOccurrences(task, OCCURRENCE_WINDOW_DAYS).forEach((occ, i) => {
        if (everyDay && i > 0 && !occ.log && !task.overrides?.[occ.date]) return;
        // Merge any per-occurrence override so an edited single occurrence
        // shows its own time/title rather than the series'.
        occurrences.push({ ...occ, task: resolveOccurrence(occ.task, occ.date) });
      });
    }

    const futureItems: SectionItem[] = [...oneTime, ...occurrences].sort(cmp);
    const byDay = new Map<string, SectionItem[]>();
    for (const item of futureItems) {
      const date = 'task' in item ? item.date : (upcomingDay(item, today) ?? itemDate(item));
      const list = byDay.get(date) ?? [];
      list.push(item);
      byDay.set(date, list);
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
    // Days in date order: the sort orders the rows inside a day, not the days.
    // In the order the rows came, a task planned ahead of its due date put its
    // day after a later one.
    for (const [date, list] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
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
  const onToday = (t: Task) =>
    t.dueDate === today || (isPlannedOn(t, today) && !(t.dueDate && t.dueDate < today));
  const dueToday: SectionItem[] = open.filter(onToday).sort(cmp);
  if (dueToday.length) {
    sections.push({ key: 'today', title: 'Today', subtitle: `${dueToday.length}`, data: dueToday });
  }
  const upcomingItems: SectionItem[] = open
    .filter(
      (t) =>
        !onToday(t) &&
        (isRecurring(t.recurrence) ? t.dueDate && t.dueDate > today : !!upcomingDay(t, today)),
    )
    .sort(dueAsc);
  if (upcomingItems.length) {
    sections.push({
      key: 'upcoming',
      title: 'Upcoming',
      subtitle: `${upcomingItems.length}`,
      accent: 'muted',
      data: upcomingItems,
    });
  }
  const anytime: SectionItem[] = open
    .filter((t) => !t.dueDate && !t.someday && !onToday(t) && !upcomingDay(t, today))
    .sort(cmp);
  if (anytime.length) {
    sections.push({
      key: 'anytime',
      title: 'Anytime',
      subtitle: `${anytime.length}`,
      accent: 'muted',
      data: anytime,
    });
  }
  // Parked, last: not now, and not lost (0065).
  const someday: SectionItem[] = open.filter((t) => t.someday).sort(cmp);
  if (someday.length) {
    sections.push({
      key: 'someday',
      title: 'Someday',
      subtitle: `${someday.length}`,
      accent: 'muted',
      data: someday,
    });
  }
  // No completed work here: Upcoming and All are lists of what's still owed,
  // ordered by date. Finished tasks have their own view, where they're grouped
  // by the day they were done — repeating them here (truncated to 50, in a
  // different order) only pushed the open work off the screen.
  return sections;
}

/** What a search shows of finished work, newest first: enough to find when
 *  something was last done without burying what's open. */
const FOUND_DONE_SHOWN = 30;

/** A search as compared: folded, and "#home" finds the tag "home". */
export function searchTerm(typed: string): string {
  return typed.trim().toLowerCase().replace(/^#/, '');
}

function matchesSearch(task: Task, term: string): boolean {
  return (
    task.title.toLowerCase().includes(term) ||
    (task.description ?? '').toLowerCase().includes(term) ||
    (task.tags ?? []).some((tag) => tag.includes(term))
  );
}

/**
 * Every task a search finds, whatever tab, list or tag is chosen: the open ones
 * as All groups them, then the finished. Searching inside the tab you were on
 * answered "Nothing here yet" about a task due tomorrow.
 */
export function searchSections(tasks: Task[], term: string, sort: TaskSortKey): TaskSection[] {
  const found = tasks.filter((t) => matchesSearch(t, term));
  const done = found
    .filter((t) => t.completed)
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
  const sections = buildSections(found, 'all', 'all', sort === 'manual' ? 'due' : sort);
  if (done.length) {
    const shown = done.slice(0, FOUND_DONE_SHOWN);
    sections.push({
      key: 'found-done',
      title: 'Done',
      subtitle: shown.length < done.length ? `${shown.length} of ${done.length}` : `${done.length}`,
      accent: 'muted',
      data: shown,
    });
  }
  return sections;
}
