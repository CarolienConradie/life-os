import type { Habit, ISODateString, Routine, Task, TimeOfDay } from '@/types';
import {
  habitsForDay,
  isRoutineStoodDownOn,
  isStandingInOn,
  localDayOf,
  routinePlannedTime,
  routineStartedTimeOn,
  timeSortKey,
  todayISO,
} from '@/utils';
import { resolveOccurrence } from '@/utils/recurrence';

/**
 * Pure builder for the Today "Up next" agenda — a single time-ordered queue that
 * merges routines, tasks, habits and the day's rituals. Kept free of React and
 * stores so the ordering is trivial to unit-test.
 *
 * Ordering: items with a time-of-day sort ascending by it; timeless items
 * ("anytime") fall to the end, ranked routine → task → habit. Rituals bookend
 * the day (morning leads, evening trails) and only appear in their phase.
 */

export type AgendaItem =
  | { key: string; kind: 'routine'; time?: string; routine: Routine }
  | { key: string; kind: 'task'; time?: string; task: Task }
  | { key: string; kind: 'habit'; time?: string; habit: Habit }
  | { key: string; kind: 'morning'; time: string }
  | { key: string; kind: 'evening'; time: string };

/**
 * A routine's representative time, in order of what the day actually knows:
 *
 *   1. when it really started on `date` — the first step ticked stamps
 *      `startedAt`, and once a routine is underway the schedule should show
 *      where it landed rather than where it was planned;
 *   2. its earliest step time;
 *   3. a type default.
 *
 * Only the day it started is re-timed: `startedAt` is compared against `date`,
 * so past and future days keep the planned time.
 */
export function routineAgendaTime(routine: Routine, date?: ISODateString): string | undefined {
  const started = routineStartedTimeOn(routine, date ?? todayISO());
  if (started) return started;
  return routinePlannedTime(routine);
}

/** Whether a routine's day schedule includes today (empty = every day). */
export function appliesToday(routine: Routine, date: Date): boolean {
  return routine.days.length === 0 || routine.days.includes(date.getDay());
}

/** True while the routine still has a step that is neither completed nor skipped. */
function hasUnhandledStep(routine: Routine): boolean {
  const skipped = routine.skippedStepIds ?? [];
  return routine.steps.some(
    (s) => !routine.completedStepIds.includes(s.id) && !skipped.includes(s.id),
  );
}

const KIND_RANK: Record<AgendaItem['kind'], number> = {
  morning: 0,
  routine: 1,
  task: 2,
  habit: 3,
  evening: 4,
};

export interface BuildAgendaInput {
  routines: Routine[];
  tasks: Task[];
  habits: Habit[];
  today: string;
  phase: TimeOfDay;
  morningDone: boolean;
  reflectionDone: boolean;
  /** Rituals the user skipped today — dropped from the agenda. */
  morningSkipped?: boolean;
  eveningSkipped?: boolean;
  /**
   * Habit ids to keep in the list even though they've been resolved, so the
   * row survives long enough for its control to finish animating. See
   * `useLinger` — without it the last tap on a habit makes the row vanish
   * mid-animation, which reads as a glitch rather than a completion.
   */
  linger?: ReadonlySet<string>;
}

export function buildAgenda({
  routines,
  tasks,
  habits,
  today,
  phase,
  morningDone,
  reflectionDone,
  morningSkipped = false,
  eveningSkipped = false,
  linger,
}: BuildAgendaInput): AgendaItem[] {
  const items: AgendaItem[] = [];
  const now = new Date();

  if (!morningDone && !morningSkipped && phase === 'morning') {
    items.push({ key: 'ritual-morning', kind: 'morning', time: '06:30' });
  }

  // Routines that apply today and still have an unhandled step.
  for (const r of routines) {
    if (!r.active || r.steps.length === 0) continue;
    // A stand-in earns its place in the day from the slot it took over, not
    // from its own schedule — "run the Saturday reset instead" on a Tuesday is
    // a Tuesday routine for exactly one Tuesday.
    if (!appliesToday(r, now) && !isStandingInOn(routines, r, today)) continue;
    // Settled without being run — skipped outright, or replaced by something
    // else — so it is gone from the queue whatever its steps say. `skipToday`
    // and `swapToday` both mark every step handled, but this doesn't depend on
    // that. Shared with the planner so the two views can't disagree.
    if (isRoutineStoodDownOn(r, today)) continue;
    if (!hasUnhandledStep(r)) continue;
    items.push({
      key: `routine-${r.id}`,
      kind: 'routine',
      time: routineAgendaTime(r, today),
      routine: r,
    });
  }

  // Open tasks due today or earlier.
  for (const t of tasks) {
    if (t.completed || !t.dueDate || t.dueDate > today) continue;
    if (t.completionLog?.some((e) => e.date === today)) continue;
    // Caught up today (its occurrence was logged against an earlier date but
    // actioned now) — don't ask for it again this day.
    if (t.completionLog?.some((e) => !!e.completedAt && localDayOf(e.completedAt) === today))
      continue;
    // Today's view of a recurring task may diverge from the series.
    const resolved = resolveOccurrence(t, today);
    items.push({ key: `task-${t.id}`, kind: 'task', time: resolved.dueTime, task: resolved });
  }

  // Habits due today that aren't done or skipped — from the same selector the
  // Habits tab and the Dashboard read, so all three agree on what is due.
  const habitDay = habitsForDay(habits, today);
  const lingering = (h: Habit) => !!linger?.has(h.id);
  for (const h of habitDay.due) {
    if (!habitDay.open.includes(h) && !lingering(h)) continue;
    items.push({ key: `habit-${h.id}`, kind: 'habit', time: h.reminderTime, habit: h });
  }

  if (!reflectionDone && !eveningSkipped && (phase === 'evening' || phase === 'night')) {
    items.push({ key: 'ritual-evening', kind: 'evening', time: '20:00' });
  }

  /** The due date of an overdue task, or null for anything else. */
  const overdueSince = (item: AgendaItem): string | null =>
    item.kind === 'task' && item.task?.dueDate && item.task.dueDate < today
      ? item.task.dueDate
      : null;

  return items.sort((a, b) => {
    // Overdue tasks lead the whole queue. Sorting purely by time put a task
    // that was due last week among today's morning items, because an overdue
    // task's due *time* stops being meaningful once its due *date* has passed.
    const ao = overdueSince(a);
    const bo = overdueSince(b);
    if (!!ao !== !!bo) return ao ? -1 : 1;
    // Both overdue: oldest first — the longer it has waited, the worse.
    if (ao && bo && ao !== bo) return ao < bo ? -1 : 1;

    // Timed items first, ascending; timeless items after, by kind then title.
    const at = timeSortKey(a.time);
    const bt = timeSortKey(b.time);
    if (at && bt) return at < bt ? -1 : at > bt ? 1 : 0;
    if (at && !bt) return -1;
    if (!at && bt) return 1;
    return KIND_RANK[a.kind] - KIND_RANK[b.kind];
  });
}
