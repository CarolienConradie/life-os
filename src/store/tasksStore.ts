import { create } from 'zustand';

import { StorageKeys } from '@/services/storage';
import { tasksService } from '@/services/tasksService';
import type {
  HabitSkipReason,
  ISODateString,
  RecurrenceRule,
  Task,
  TaskCategory,
  TaskLogEntry,
  TaskOverride,
  TaskPriority,
  TaskRecurrence,
  TaskReminder,
  TaskStep,
} from '@/types';
import {
  anchorDayFor,
  bucketTasksForDay,
  createId,
  doneEntriesOn,
  fireCompletionFeedback,
  isRecurring,
  isTaskDoneOn,
  isTaskOpenOn,
  logForDate,
  movesAfter,
  nextDueDate,
  normalizeTags,
  ruleOf,
  todayISO,
  withStepToggled,
} from '@/utils';

import { currentUserId } from './currentUser';
import {
  addRecord,
  type EditableSlice,
  editRecords,
  forgetRecord,
  loadRecords,
  removeRecords,
  restoreRecord,
} from './recordSync';
import { memoSelector, memoSelectorByDay } from './selectorCache';

export interface NewTaskInput {
  title: string;
  description?: string;
  category: TaskCategory;
  priority: TaskPriority;
  recurrence: TaskRecurrence;
  dueDate?: string;
  dueTime?: string;
  reminderEnabled?: boolean;
  recurrenceDays?: number[];
  recurrenceAnchorDay?: number;
  recurrenceRule?: RecurrenceRule;
  /** More than "at the time" (0068); `reminderEnabled` says whether it has one. */
  reminders?: TaskReminder[];
  /** The section of its list (0069). */
  section?: string;
  tags?: string[];
  estimateMinutes?: number;
  plannedOn?: ISODateString;
  someday?: boolean;
  steps?: TaskStep[];
}

/** How far ahead to check for "next pending" roll-forward. */
const MAX_ROLL_GUARD = 60;

/** The task with its day-of-month anchor filled in, for a preset that predates
 *  the anchor — so its repeat reads from the intended day, not a clamped one. */
const withAnchor = (task: Task, anchor: number | undefined): Task =>
  task.recurrenceAnchorDay === undefined && anchor !== undefined
    ? { ...task, recurrenceAnchorDay: anchor }
    : task;

interface TasksState {
  tasks: Task[];
  loaded: boolean;
  load: () => Promise<void>;
  /** Adds a task and resolves with it, as stored locally. */
  add: (input: NewTaskInput) => Promise<Task>;
  update: (id: string, patch: Partial<Task>) => Promise<void>;
  toggle: (id: string) => Promise<void>;
  /** Log an occurrence for a recurring task: completed / skipped / missed. */
  logOccurrence: (
    id: string,
    date: ISODateString,
    status: TaskLogEntry['status'],
    note?: string,
    reason?: HabitSkipReason,
  ) => Promise<void>;
  /**
   * Put a task's day back as `snapshot` had it: done or not, its log and its
   * due date. The undo of a tick, a skip or a move.
   */
  revert: (snapshot: Task) => Promise<void>;
  /**
   * Edit a single occurrence of a recurring task, leaving the rest of the
   * series alone. `date` is the occurrence's scheduled date. Passing an empty
   * patch clears the override (back to matching the series).
   */
  updateOccurrence: (id: string, date: ISODateString, patch: TaskOverride) => Promise<void>;
  /**
   * Undo an occurrence: drop its log entry and rewind the due date to it.
   * The counterpart to `logOccurrence` — without it a completed occurrence
   * could only be re-completed, never unchecked.
   */
  clearOccurrence: (id: string, date: ISODateString) => Promise<void>;
  /** Un-tick a repeating task for `date`: every entry that makes it done that
   *  day — its own and any ticked ahead — cleared at once. */
  untickDay: (id: string, date: ISODateString) => Promise<void>;
  reschedule: (id: string, dueDate?: string) => Promise<void>;
  /** Tick a step for `day` (see `stepDay`), or un-tick it. Never finishes the
   *  task: the last step only offers to. */
  toggleStep: (id: string, stepId: string, day: ISODateString) => Promise<void>;
  /** Add a step at the end. */
  addStep: (id: string, title: string) => Promise<void>;
  /** Take a step out into a task of its own — the parent's category, and a
   *  one-off parent's plan. Resolves with the new task. */
  stepToTask: (id: string, stepId: string) => Promise<Task | null>;
  /**
   * Plan one-off tasks for `date` (undefined takes them off any plan). Their
   * due dates stay as they are; a parked task comes out of Someday.
   */
  planFor: (ids: string[], date?: ISODateString) => Promise<void>;
  /** Park one-off tasks in Someday (no due date, no plan), or bring them back. */
  setSomeday: (ids: string[], on: boolean) => Promise<void>;
  /**
   * Persist a hand-chosen order. `orderedIds` is the full visible list after the
   * drag; every id in it is assigned a dense `sortIndex` so the order survives
   * reload and sync. Tasks outside the list keep whatever index they had.
   */
  reorder: (orderedIds: string[]) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Drop a task the server has already deleted (a realtime DELETE). Local only. */
  forget: (id: string) => void;
  /** Reinserts a previously-removed task (used by the undo toast). */
  restore: (task: Task) => Promise<void>;
  // Batch operations (multi-select)
  /** Complete every still-open task in `ids` (recurring ones log today's occurrence). */
  completeMany: (ids: string[]) => Promise<void>;
  /** Delete every task in `ids` in one local commit, then sync each removal. */
  removeMany: (ids: string[]) => Promise<void>;
  /** Set the due date on every task in `ids` (undefined clears it). */
  rescheduleMany: (ids: string[], dueDate?: string) => Promise<void>;
}

export const taskRecords: EditableSlice<Task> = {
  entity: 'tasks',
  service: () => tasksService,
  cacheKey: StorageKeys.tasks,
  read: () => useTasksStore.getState().tasks,
  write: (tasks) => useTasksStore.setState({ tasks }),
  markLoaded: () => useTasksStore.setState({ loaded: true }),
  newest: 'first',
};

/**
 * Every change to a task goes through here, one or many at a time.
 *
 * A changed due date or plan is kept as a move (0066), so every path that moves
 * a day records it: reschedule, batch, the form, a drag.
 */
async function editTasks(edits: ReadonlyMap<string, Partial<Task>>): Promise<void> {
  const at = new Date().toISOString();
  const withMoves = new Map(edits);
  for (const task of taskRecords.read()) {
    const patch = edits.get(task.id);
    const moves = patch && movesAfter(task, patch, at);
    if (moves) withMoves.set(task.id, { ...patch, moves });
  }
  await editRecords(taskRecords, withMoves, at);
}

/**
 * Advance a recurring task to the first occurrence it still owes, marking every
 * scheduled occurrence that passed unlogged as an owned miss.
 *
 * `log` is mutated in place; the new due date is returned.
 *
 * What "still owes" means, and why it is not "the next one"
 *
 * A repeating task is a cadence, not a backlog. Missing Monday, Tuesday and
 * Wednesday of a daily task does not mean three sessions are owed — it means
 * three days went by. So actioning one occurrence rolls all the way to the
 * present rather than one period at a time, and the days in between are
 * recorded as misses rather than quietly deleted or left pending.
 *
 * Completing already did this ("one tap brings the task current no matter how
 * far behind it is"); skipping had its own loop that only stepped past dates
 * already in the log, so skipping a task that was three days behind left it two
 * days behind and still overdue. Two paths, one rule, one implementation.
 *
 * An occurrence in the future is left alone: it starts past `today`, so the
 * first step lands beyond the present and nothing is marked missed. Skipping
 * next week is a statement about next week.
 */
function advanceToPending(
  log: TaskLogEntry[],
  from: ISODateString,
  task: Task,
  today: ISODateString,
  now: string,
): ISODateString | null {
  // "Every!" (0067): one occurrence at a time, the next counted from today —
  // when it was done or set aside — so nothing in between was ever owed.
  if (ruleOf(task)?.fromDone) {
    return nextDueDate(task, from, { doneOn: today, logged: log.length });
  }
  let cursor = from;
  for (let guard = 0; guard < MAX_ROLL_GUARD; guard += 1) {
    const next = nextDueDate(task, cursor, { logged: log.length });
    if (next === null) return null; // the repeat has ended
    if (next === cursor) break; // degenerate rule that can't advance
    cursor = next;
    // Already decided — keep going, whichever way it was decided.
    if (log.some((e) => e.date === cursor)) continue;
    // Scheduled, unlogged, and the day is gone: an owned miss.
    if (cursor < today) {
      log.push({ date: cursor, status: 'missed', completedAt: now });
      continue;
    }
    break; // the first occurrence still genuinely pending
  }
  return cursor;
}

export const useTasksStore = create<TasksState>((set, get) => ({
  tasks: [],
  loaded: false,

  load: () => loadRecords(taskRecords),

  async add(input) {
    const uid = currentUserId();
    const now = new Date().toISOString();
    const task: Task = {
      id: createId('task'),
      userId: uid ?? 'local',
      title: input.title.trim(),
      description: input.description?.trim() || undefined,
      category: input.category,
      priority: input.priority,
      recurrence: input.recurrence,
      dueDate: input.dueDate,
      dueTime: input.dueTime,
      reminderEnabled: input.reminderEnabled,
      ...(input.reminders && input.reminders.length > 0 && { reminders: input.reminders }),
      ...(input.section && { section: input.section }),
      recurrenceDays: input.recurrence === 'custom' ? input.recurrenceDays : undefined,
      // Capture the intended day-of-month up front, before any month can clamp it.
      recurrenceAnchorDay:
        input.recurrenceAnchorDay ?? anchorDayFor(input.recurrence, input.dueDate),
      ...(input.recurrenceRule &&
        input.recurrence !== 'none' && {
          recurrenceRule: input.recurrenceRule,
        }),
      tags: input.tags && input.tags.length > 0 ? normalizeTags(input.tags) : undefined,
      estimateMinutes: input.estimateMinutes,
      ...(input.steps && input.steps.length > 0 && { steps: input.steps }),
      // Parked means no dates; a date or a plan means not parked.
      ...(input.plannedOn && !input.someday && { plannedOn: input.plannedOn }),
      ...(input.someday && !input.dueDate && { someday: true }),
      completed: false,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await addRecord(taskRecords, task);
    return task;
  },

  update: (id, patch) => editTasks(new Map([[id, patch]])),

  async toggle(id) {
    const task = get().tasks.find((t) => t.id === id);
    if (!task) return;

    // Recurring task shown as a whole row: complete the occurrence at its
    // *current due date* (not today) and reconcile to the present.
    //
    // The old code always logged today, so completing an overdue recurring task
    // recorded a phantom "done today" and silently dropped the occurrences that
    // were actually missed. Instead: mark the due occurrence completed, record
    // any scheduled occurrences strictly between the due date and today as owned
    // misses, and roll the due date forward to the first occurrence that is
    // still pending (>= today). One tap brings the task current no matter how
    // far behind it is.
    if (!task.completed && isRecurring(task.recurrence)) {
      const today = todayISO();
      // Done today, so the row shows a ticked box (`isCompletedToday`), and a
      // tap on a ticked box is an un-tick. It used to complete the *next*
      // occurrence instead — the due date had already rolled to tomorrow — so
      // tapping a finished task quietly did tomorrow's too. An un-tick clears
      // everything that makes it done today, so one tap always unchecks it.
      const doneToday = doneEntriesOn(task, today);
      if (doneToday.length > 0) {
        await get().untickDay(id, today);
        return;
      }
      const due = task.dueDate ?? today;
      if (logForDate(task, due)) return; // this occurrence is already actioned

      const anchor = task.recurrenceAnchorDay ?? anchorDayFor(task.recurrence, task.dueDate ?? due);
      const now = new Date().toISOString();
      const log = [...(task.completionLog ?? [])];
      const putStatus = (date: ISODateString, status: TaskLogEntry['status']) => {
        const idx = log.findIndex((e) => e.date === date);
        const entry: TaskLogEntry = { date, status, completedAt: now };
        if (idx >= 0) log[idx] = entry;
        else log.push(entry);
      };

      putStatus(due, 'completed');

      const cursor = advanceToPending(log, due, withAnchor(task, anchor), today, now);

      const patch: Partial<Task> = {
        completionLog: log,
        // A repeat that has ended (0067) is done, at its last occurrence.
        ...(cursor === null
          ? { completed: true, completedAt: now }
          : { dueDate: cursor, completed: false, completedAt: null }),
      };
      if (task.recurrenceAnchorDay === undefined && anchor !== undefined) {
        patch.recurrenceAnchorDay = anchor;
      }
      await get().update(id, patch);
      void fireCompletionFeedback('taskComplete');
      return;
    }

    const completed = !task.completed;
    await get().update(id, {
      completed,
      completedAt: completed ? new Date().toISOString() : null,
    });
    // Only completing is celebrated; un-ticking is a correction, not a win.
    if (completed) void fireCompletionFeedback('taskComplete');
  },

  async logOccurrence(id, date, status, note, reason) {
    const task = get().tasks.find((t) => t.id === id);
    if (!task || !isRecurring(task.recurrence)) return;

    const now = new Date().toISOString();
    const entry: TaskLogEntry = { date, status, completedAt: now };
    if (note) entry.note = note;
    if (reason && status === 'skipped') entry.reason = reason;

    // Replace existing log for same date, or append.
    const log = task.completionLog ?? [];
    const idx = log.findIndex((e) => e.date === date);
    const nextLog =
      idx >= 0 ? [...log.slice(0, idx), entry, ...log.slice(idx + 1)] : [...log, entry];

    // Roll clamping to the intended day-of-month, not the previous (possibly
    // clamped) due date. Legacy tasks created before the anchor existed derive
    // one from their current due date — the best we can do without the original
    // day, and it's persisted below so it can't drift further.
    const anchor = task.recurrenceAnchorDay ?? anchorDayFor(task.recurrence, task.dueDate ?? date);

    const patch: Partial<Task> = {
      completionLog: nextLog,
      completed: false,
      completedAt: null,
    };
    // A later occurrence decided ahead of one still owed — next Thursday
    // skipped from Upcoming while today's is waiting — is recorded on its own
    // day and moves nothing. Rolling from it used to carry the series past
    // today and every day in between, so they vanished with no entry at all.
    // The series steps over the decided day when it gets there:
    // `advanceToPending` passes dates already in the log.
    if (!task.dueDate || date <= task.dueDate) {
      // Same reconcile-to-the-present roll completing uses — see `advanceToPending`.
      const cursor = advanceToPending(nextLog, date, withAnchor(task, anchor), todayISO(), now);
      // A repeat that has ended (0067) is done, at its last occurrence.
      if (cursor === null) {
        patch.completed = true;
        patch.completedAt = now;
      } else patch.dueDate = cursor;
    }
    // Persist a backfilled anchor so it's captured once, not re-derived from a
    // clamped date on the next roll.
    if (task.recurrenceAnchorDay === undefined && anchor !== undefined) {
      patch.recurrenceAnchorDay = anchor;
    }
    await get().update(id, patch);
    // Skipped and missed both get the calm "set aside" acknowledgement — an
    // occurrence you decided against still deserves a reply, not silence.
    if (status === 'completed') void fireCompletionFeedback('taskComplete');
    else void fireCompletionFeedback('skipped');
  },

  async updateOccurrence(id, date, patch) {
    const task = get().tasks.find((t) => t.id === id);
    if (!task) return;
    const next = { ...(task.overrides ?? {}) };
    const merged = { ...(next[date] ?? {}), ...patch };
    // Drop keys that match the series again, and the whole entry once it is
    // empty — an override that says nothing is just noise to sync and read.
    for (const [k, v] of Object.entries(merged)) {
      if (v === undefined || v === (task as unknown as Record<string, unknown>)[k]) {
        delete (merged as Record<string, unknown>)[k];
      }
    }
    if (Object.keys(merged).length === 0) delete next[date];
    else next[date] = merged;
    await get().update(id, { overrides: next });
  },

  async untickDay(id, date) {
    const task = get().tasks.find((t) => t.id === id);
    if (!task) return;
    const cleared = new Set(doneEntriesOn(task, date).map((e) => e.date));
    if (cleared.size === 0) return;
    const patch: Partial<Task> = {
      completionLog: (task.completionLog ?? []).filter((e) => !cleared.has(e.date)),
    };
    // Pending again from the earliest of them, as `clearOccurrence` does for one.
    const earliest = [...cleared].sort()[0]!;
    if (isRecurring(task.recurrence) && (!task.dueDate || earliest < task.dueDate)) {
      patch.dueDate = earliest;
    }
    // A repeat that had ended on it is open again.
    if (task.completed && isRecurring(task.recurrence)) {
      patch.completed = false;
      patch.completedAt = null;
    }
    await get().update(id, patch);
  },

  async clearOccurrence(id, date) {
    const task = get().tasks.find((t) => t.id === id);
    if (!task) return;
    const log = (task.completionLog ?? []).filter((e) => e.date !== date);
    const patch: Partial<Task> = { completionLog: log };
    // The occurrence is pending again, so the series is due at the earliest
    // unhandled date — which is this one if it precedes the current due date.
    if (isRecurring(task.recurrence) && (!task.dueDate || date < task.dueDate)) {
      patch.dueDate = date;
    }
    // A repeat that had ended on it is open again.
    if (task.completed && isRecurring(task.recurrence)) {
      patch.completed = false;
      patch.completedAt = null;
    }
    await get().update(id, patch);
  },

  async revert(snapshot) {
    const current = get().tasks.find((t) => t.id === snapshot.id);
    if (!current) return;
    await get().update(snapshot.id, {
      completed: snapshot.completed,
      completedAt: snapshot.completedAt ?? null,
      completionLog: snapshot.completionLog ?? [],
      dueDate: snapshot.dueDate,
      recurrenceAnchorDay: snapshot.recurrenceAnchorDay,
      // The plan and Someday only when they changed: named on a write only
      // when set or cleared (0065).
      ...(current.plannedOn !== snapshot.plannedOn && { plannedOn: snapshot.plannedOn }),
      ...(!!current.someday !== !!snapshot.someday && { someday: !!snapshot.someday }),
      // An undone move is no move: whenever this puts a date back, the moves go
      // back as they were too, rather than the undo counting as one (0066).
      ...((current.moves?.length ?? 0) !== (snapshot.moves?.length ?? 0) ||
      current.dueDate !== snapshot.dueDate ||
      current.plannedOn !== snapshot.plannedOn
        ? { moves: snapshot.moves }
        : {}),
    });
  },

  async toggleStep(id, stepId, day) {
    const task = get().tasks.find((t) => t.id === id);
    if (!task?.steps?.some((s) => s.id === stepId)) return;
    await get().update(id, { steps: withStepToggled(task, stepId, day) });
  },

  async addStep(id, title) {
    const task = get().tasks.find((t) => t.id === id);
    const trimmed = title.trim();
    if (!task || !trimmed) return;
    await get().update(id, {
      steps: [...(task.steps ?? []), { id: createId('step'), title: trimmed }],
    });
  },

  async stepToTask(id, stepId) {
    const parent = get().tasks.find((t) => t.id === id);
    const step = parent?.steps?.find((s) => s.id === stepId);
    if (!parent || !step) return null;
    const rest = parent.steps!.filter((s) => s.id !== stepId);
    const [, created] = await Promise.all([
      get().update(id, { steps: rest.length > 0 ? rest : undefined }),
      get().add({
        title: step.title,
        category: parent.category,
        priority: 'none',
        recurrence: 'none',
        // A one-off's plan comes along; a repeat's days are its own.
        ...(!isRecurring(parent.recurrence) &&
          parent.plannedOn &&
          !parent.completed && { plannedOn: parent.plannedOn }),
      }),
    ]);
    return created;
  },

  async planFor(ids, date) {
    const edits = new Map<string, Partial<Task>>();
    for (const task of get().tasks.filter((t) => ids.includes(t.id))) {
      // A repeat is on its own days already; it has no plan of its own.
      if (isRecurring(task.recurrence) || task.plannedOn === date) continue;
      edits.set(task.id, { plannedOn: date, ...(task.someday && { someday: false }) });
    }
    await editTasks(edits);
  },

  async setSomeday(ids, on) {
    const edits = new Map<string, Partial<Task>>();
    for (const task of get().tasks.filter((t) => ids.includes(t.id))) {
      if (isRecurring(task.recurrence) || !!task.someday === on) continue;
      edits.set(
        task.id,
        on
          ? {
              someday: true,
              ...(task.dueDate && { dueDate: undefined }),
              ...(task.plannedOn && { plannedOn: undefined }),
            }
          : { someday: false },
      );
    }
    await editTasks(edits);
  },

  reschedule: (id, dueDate) => get().rescheduleMany([id], dueDate),

  async reorder(orderedIds) {
    const position = new Map(orderedIds.map((id, i) => [id, i]));
    const edits = new Map<string, Partial<Task>>();
    for (const task of get().tasks) {
      const idx = position.get(task.id);
      if (idx !== undefined && task.sortIndex !== idx) edits.set(task.id, { sortIndex: idx });
    }
    await editTasks(edits);
  },

  remove: (id) => removeRecords(taskRecords, [id]),

  forget: (id) => forgetRecord(taskRecords, id),

  restore: (task) => restoreRecord(taskRecords, task),

  async completeMany(ids) {
    // Reuse the single-task path so recurring tasks still log an occurrence and
    // roll forward correctly; only act on tasks that are still open.
    for (const id of ids) {
      const task = get().tasks.find((t) => t.id === id);
      // Already done today is not open: toggling it would un-tick it.
      if (task && !task.completed && !isTaskDoneOn(task)) await get().toggle(id);
    }
  },

  removeMany: (ids) => removeRecords(taskRecords, ids),

  async rescheduleMany(ids, dueDate) {
    // `dueDate` undefined clears the date (the service goes by the key being
    // there). A date brings a parked task out of Someday.
    const edits = new Map<string, Partial<Task>>();
    for (const task of get().tasks.filter((t) => ids.includes(t.id))) {
      edits.set(task.id, { dueDate, ...(dueDate && task.someday && { someday: false }) });
    }
    await editTasks(edits);
  },
}));

// Selectors

/**
 * True when the task was completed today.
 *
 * Delegates to `isTaskDoneOn`, which is where every surface's idea of "done
 * today" now lives — this used to be a second copy, and the Tasks tab had a
 * third. Kept as a named export because it reads better at the call sites and
 * a lot of them exist.
 */
export function isCompletedToday(task: Task): boolean {
  return isTaskDoneOn(task, todayISO());
}

/** Open tasks due today OR earlier (overdue). Named for its usage in the
 *  Dashboard "Up next" queue where both belong. */
export const selectDueOrOverdue = memoSelectorByDay(
  (s: TasksState) => s.tasks,
  (s: TasksState) => s.tasks.filter((t) => isTaskOpenOn(t, todayISO())),
);

/** Open tasks whose dueDate is strictly before today. */
export const selectOverdue = memoSelectorByDay(
  (s: TasksState) => s.tasks,
  (s: TasksState) => s.tasks.filter((t) => isTaskOpenOn(t) && t.dueDate && t.dueDate < todayISO()),
);

/**
 * Tasks for the dashboard "Today's tasks" card: everything due today or overdue,
 * plus anything completed today (recurring tasks bump their due date forward on
 * completion, so they'd otherwise fall out). Completed ones demote to the bottom
 * so a finished day stays visible without burying what's still open.
 */
/**
 * Today's list for the dashboard: open, then set aside, then done.
 *
 * The skipped ones are new here. They were filtered out entirely, which meant a
 * recurring task you had skipped vanished from Today while still sitting on the
 * Tasks tab — two pages disagreeing about the same day. Showing them, marked as
 * skipped, is also the honest record: deciding not to do something is a
 * decision, and a list that hides it is a list that says the day was emptier
 * than it was.
 */
export const selectDashboardTasks = memoSelectorByDay(
  (s: TasksState) => s.tasks,
  (s: TasksState) => {
    const { open, skipped, done } = bucketTasksForDay(s.tasks, todayISO());
    return [...open, ...skipped, ...done];
  },
);

/** Every distinct tag in use, sorted — powers tag suggestions and the filter. */
export const selectAllTags = memoSelector(
  (s: TasksState) => s.tasks,
  (s: TasksState) => {
    const set = new Set<string>();
    for (const t of s.tasks) for (const tag of t.tags ?? []) set.add(tag);
    return Array.from(set).sort();
  },
);
