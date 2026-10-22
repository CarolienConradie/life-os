import type {
  DayContext,
  DayContextKind,
  Habit,
  HabitMeasure,
  ID,
  ISODateString,
  Routine,
  Task,
  TaskPriority,
} from '@/types';
// Module by module, with extensions: this file also runs under Deno, in the
// day-pack Edge Function (supabase/functions/_shared/dayPackHandler.ts), and
// Deno loads only what it is pointed at.
import { addDays } from '@/utils/date.ts';
import { tasksOnDay } from '@/utils/dayTimeline.ts';
import { habitsForDay } from '@/utils/habitDay.ts';
import { dayAmount } from '@/utils/habitMeasure.ts';
import { resolveOccurrence } from '@/utils/recurrence.ts';
import { routineDayState, type RoutineDayStatus, withDailyReset } from '@/utils/routineDay.ts';
import { stepsFor } from '@/utils/routineSteps.ts';
import { periodCompletions, spanOf, targetOn } from '@/utils/streak.ts';

import { type AgendaItem, compareAgendaItems, routineSlotTime } from './agenda.ts';

/**
 * The day pack: the next week of what's due, as one JSON document, for a
 * device that works offline from it — the e-ink planner. Served by the
 * `day-pack` Edge Function; the format is set out in docs/day-pack.md.
 *
 * Nothing here decides what is due. Each day is read by the same functions
 * the app reads it with — `habitsForDay`, `routineDayState`, `tasksOnDay` —
 * and ordered by Up next's own comparator, so a device holding a pack cannot
 * disagree with the phone about the day. Schedules arrive resolved: a device
 * never sees a repeat rule, only the days it lands on.
 *
 * Bump the version for a change a device already reading the pack would
 * misread — a field renamed, removed or changed in meaning. A new field is not
 * one: readers ignore what they don't know.
 */
export const DAY_PACK_VERSION = 1;
/** Today and the six days after it. */
export const DAY_PACK_DAYS = 7;

export interface DayPack {
  version: typeof DAY_PACK_VERSION;
  /** When the pack was made, as an instant (UTC). */
  generatedAt: string;
  /** The IANA zone its days are read in. */
  timeZone: string;
  /** The first day, and the one overdue tasks are owed on. */
  today: ISODateString;
  /** Every habit a day below names, by id. */
  habits: Record<ID, PackHabit>;
  /** Every routine a day below names, by id, with all of its steps. */
  routines: Record<ID, PackRoutine>;
  days: PackDay[];
}

export interface PackHabit {
  name: string;
  /** An Ionicons name, as the app shows it. */
  icon: string;
  color: string;
  /** What a count is of, when it's more than "times": "glasses", "pages". */
  unit?: string;
  /** Set for a habit measured in an amount rather than counted in taps. */
  measure?: HabitMeasure;
}

export interface PackRoutine {
  name: string;
  type: string;
  /** In order. A day lists which of them it asks for. */
  steps: PackStep[];
}

export interface PackStep {
  id: ID;
  title: string;
  emoji?: string;
  /** 'HH:mm' */
  time?: string;
  minutes?: number;
  /** Shown and can be done, but never asked for. */
  optional?: true;
  /** Kept in "essentials only" on a rough day. */
  essential?: true;
  note?: string;
  /** The habit a tick of this step counts toward, and what one tick is worth
   *  to a habit measured in an amount. */
  habit?: { id: ID; amount?: number };
}

export interface PackDay {
  date: ISODateString;
  /** The day's habits, routines and tasks, in Up next's order. */
  items: PackItem[];
  /** Day-context entries: ill, travelling, a deadline. */
  context: { kind: DayContextKind; note?: string }[];
}

export type PackItem = PackHabitItem | PackRoutineItem | PackTaskItem;

export interface PackHabitItem {
  kind: 'habit';
  id: ID;
  /** 'HH:mm', or a part of the day: 'morning' | 'afternoon' | 'evening'. */
  time?: string;
  status: 'open' | 'done' | 'skipped';
  /** Completions in the period holding this day: the day, or for a habit
   *  owed across a span, the span. */
  count: number;
  target: number;
  /** The span `count` and `target` are across, for a habit owed "3 times a
   *  week" rather than on each of its days. */
  span?: { start: ISODateString; end: ISODateString };
  /** A measured habit's amount logged on the day, in its unit. */
  amount?: number;
}

export interface PackRoutineItem {
  kind: 'routine';
  id: ID;
  time?: string;
  status: RoutineDayStatus;
  /** The day's step ids, in order. */
  steps: ID[];
  done?: ID[];
  skipped?: ID[];
  /** The routine this one runs in place of, that day. */
  insteadOf?: ID;
}

export interface PackTaskItem {
  kind: 'task';
  id: ID;
  title: string;
  /** 'HH:mm', or a part of the day. */
  time?: string;
  /** Which occurrence this is: the date to cite when it's ticked. Earlier than
   *  the day for one carried over as overdue. */
  occurrence: ISODateString;
  done: boolean;
  overdue?: true;
  /** On the day because it was planned for it, not because it's due. */
  planned?: true;
  priority: TaskPriority;
  minutes?: number;
}

export interface DayPackInput {
  habits: Habit[];
  routines: Routine[];
  tasks: Task[];
  dayContext: DayContext[];
  /** The device's today. */
  today: ISODateString;
  timeZone: string;
  generatedAt: string;
}

export function buildDayPack(input: DayPackInput): DayPack {
  const { habits, routines, tasks, dayContext, today } = input;
  const usedHabits = new Map<ID, Habit>();
  const usedRoutines = new Map<ID, Routine>();
  const days: PackDay[] = [];

  for (let i = 0; i < DAY_PACK_DAYS; i += 1) {
    const date = addDays(today, i);
    const agenda: AgendaItem[] = [];
    const packed = new Map<string, PackItem>();
    const add = (item: AgendaItem, pack: PackItem) => {
      agenda.push(item);
      packed.set(item.key, pack);
    };

    for (const r of routines) {
      if (!r.active || r.steps.length === 0) continue;
      const day = routineDayState(r, routines, date);
      if (!day.due) continue;
      const steps = stepsFor(r, date).map((s) => s.id);
      const live = withDailyReset(r, date);
      const done = live.completedStepIds.filter((id) => steps.includes(id));
      const skipped = (live.skippedStepIds ?? []).filter(
        (id) => steps.includes(id) && !done.includes(id),
      );
      const time = routineSlotTime(r, day, date);
      usedRoutines.set(r.id, r);
      add(
        { key: `routine-${r.id}`, kind: 'routine', time, routine: r },
        {
          kind: 'routine',
          id: r.id,
          ...(time && { time }),
          status: day.status,
          steps,
          ...(done.length > 0 && { done }),
          ...(skipped.length > 0 && { skipped }),
          ...(day.standingInFor && { insteadOf: day.standingInFor.id }),
        },
      );
    }

    for (const { task: series, occurrenceDate, completed } of tasksOnDay(tasks, date, today)) {
      // The occurrence as it reads that day, moved or retitled on its own.
      const task = resolveOccurrence(series, occurrenceDate);
      add(
        // Up next reads an overdue task by its due date; here that is the
        // occurrence, so a repeat's later days are not read as overdue.
        {
          key: `task-${task.id}-${occurrenceDate}`,
          kind: 'task',
          time: task.dueTime,
          task: { ...task, dueDate: occurrenceDate },
        },
        {
          kind: 'task',
          id: task.id,
          title: task.title,
          ...(task.dueTime && { time: task.dueTime }),
          occurrence: occurrenceDate,
          done: completed,
          ...(occurrenceDate < date && { overdue: true as const }),
          ...(task.plannedOn === date && task.dueDate !== date && { planned: true as const }),
          priority: task.priority,
          ...(task.estimateMinutes && { minutes: task.estimateMinutes }),
        },
      );
    }

    const habitDay = habitsForDay(habits, date);
    for (const h of habitDay.due) {
      const span = spanOf(h, date);
      usedHabits.set(h.id, h);
      add(
        { key: `habit-${h.id}`, kind: 'habit', time: h.reminderTime, habit: h },
        {
          kind: 'habit',
          id: h.id,
          ...(h.reminderTime && { time: h.reminderTime }),
          status: habitDay.skipped.includes(h)
            ? 'skipped'
            : habitDay.done.includes(h)
              ? 'done'
              : 'open',
          count: periodCompletions(h, date),
          target: targetOn(h, date),
          ...(span && { span }),
          ...(h.measure && { amount: dayAmount(h, date) }),
        },
      );
    }

    days.push({
      date,
      items: agenda.sort(compareAgendaItems(date)).map((item) => packed.get(item.key)!),
      context: dayContext
        .filter((c) => c.date === date)
        .map((c) => ({ kind: c.kind, ...(c.note && { note: c.note }) })),
    });
  }

  return {
    version: DAY_PACK_VERSION,
    generatedAt: input.generatedAt,
    timeZone: input.timeZone,
    today,
    habits: Object.fromEntries([...usedHabits].map(([id, h]) => [id, packHabit(h)])),
    routines: Object.fromEntries([...usedRoutines].map(([id, r]) => [id, packRoutine(r)])),
    days,
  };
}

function packHabit(h: Habit): PackHabit {
  return {
    name: h.name,
    icon: h.icon,
    color: h.color,
    ...(h.unit && { unit: h.unit }),
    ...(h.measure && { measure: h.measure }),
  };
}

function packRoutine(r: Routine): PackRoutine {
  return {
    name: r.name,
    type: r.type,
    steps: r.steps.map((s) => ({
      id: s.id,
      title: s.title,
      ...(s.emoji && { emoji: s.emoji }),
      ...(s.timeBlock && { time: s.timeBlock }),
      ...(s.durationMinutes && { minutes: s.durationMinutes }),
      ...(s.optional && { optional: true as const }),
      ...(s.essential && { essential: true as const }),
      ...(s.note && { note: s.note }),
      ...(s.habit && {
        habit: { id: s.habit.id, ...(s.habit.amount !== undefined && { amount: s.habit.amount }) },
      }),
    })),
  };
}
