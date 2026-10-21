import { create } from 'zustand';

import { isDuplicateKeyError, isMissingRowError } from '@/services/pgErrors';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import {
  hydrateSyncLedger,
  noteDeletedLocally,
  noteDeletedRemotely,
  noteRestored,
  noteSynced,
  reconcileDeletions,
  wasConfirmedByServer,
} from '@/services/syncLedger';
import { enqueueMissingCreates, useSyncQueue } from '@/services/syncQueue';
import { tasksService } from '@/services/tasksService';
import type {
  HabitSkipReason,
  ISODateString,
  RecurrenceRule,
  Task,
  TaskCategory,
  TaskLogEntry,
  TaskMove,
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
  mergeByUpdatedAt,
  movesAfter,
  nextDueDate,
  normalizeTags,
  ruleOf,
  splitPending,
  todayISO,
  withStepToggled,
} from '@/utils';

import { currentUserId } from './currentUser';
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
  // ── Batch operations (multi-select) ────────────────────────────────────────
  /** Complete every still-open task in `ids` (recurring ones log today's occurrence). */
  completeMany: (ids: string[]) => Promise<void>;
  /** Delete every task in `ids` in one local commit, then sync each removal. */
  removeMany: (ids: string[]) => Promise<void>;
  /** Set the due date on every task in `ids` (undefined clears it). */
  rescheduleMany: (ids: string[], dueDate?: string) => Promise<void>;
}

function persist(tasks: Task[]) {
  void cache.set(StorageKeys.tasks, tasks);
}

/**
 * Local-first task store. Mutations apply immediately to local state + cache,
 * then sync to Supabase in the background when configured. This keeps the UI
 * instant and fully usable offline.
 */
/**
 * Advance a recurring task to the first occurrence it still owes, marking every
 * scheduled occurrence that passed unlogged as an owned miss.
 *
 * `log` is mutated in place; the new due date is returned.
 *
 * ── What "still owes" means, and why it is not "the next one" ───────────────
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

  async load() {
    const cached = await cache.get<Task[]>(StorageKeys.tasks);
    if (cached) set({ tasks: cached, loaded: true });

    const uid = currentUserId();
    if (!uid || !isSupabaseConfigured) {
      set({ loaded: true });
      return;
    }
    await hydrateSyncLedger();
    try {
      // Settle deletions in both directions *before* merging: drop tasks deleted
      // on another device, and ignore rows whose local delete hasn't landed yet.
      // Without this the re-push below reads a task deleted elsewhere as one the
      // server never received, and uploads it again.
      const { remote, local } = reconcileDeletions(
        'tasks',
        await tasksService.list(uid),
        get().tasks,
      );
      // Preserve locally-created records that never synced, then last-write-
      // wins merge everything else so a fresher local edit isn't clobbered
      // by a stale server copy.
      const { pending } = splitPending(remote, local);
      const merged = mergeByUpdatedAt(local, remote);
      set({ tasks: merged, loaded: true });
      persist(merged);
      noteSynced(
        'tasks',
        remote.map((t) => t.id),
      );

      // Re-push anything the server doesn't have.
      //
      // This used to assume the sync engine still had a queued create for every
      // local-only task. It doesn't always: an op the server refuses 8 times is
      // set aside, and a signed-out or cleared queue holds nothing, so a spell of
      // failing writes orphaned those tasks — they stayed on the device that
      // made them, with nothing left to push them. Reconciling on load makes the
      // orphan self-healing instead of terminal.
      enqueueMissingCreates('tasks', pending, uid);
    } catch {
      set({ loaded: true });
    }
  },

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
    const next = [task, ...get().tasks];
    set({ tasks: next });
    persist(next);

    if (uid && isSupabaseConfigured) {
      try {
        const saved = await tasksService.create(task);
        set({ tasks: get().tasks.map((t) => (t.id === task.id ? saved : t)) });
        persist(get().tasks);
      } catch (err) {
        // The row is already on the server (a previous insert landed, or a
        // reconciliation pushed it). Nothing to retry — that's the end state
        // this op wanted.
        if (isDuplicateKeyError(err)) return task;
        // Queue for background retry — no more silent drops. The message is
        // recorded up front (not only on the first retry) so a schema mismatch
        // like a missing column is visible in the sync indicator immediately
        // rather than showing an unexplained "1 unsynced" for hours.
        useSyncQueue.getState().enqueue({
          entity: 'tasks',
          kind: 'create',
          recordId: task.id,
          userId: uid,
          payload: task as unknown as Record<string, unknown>,
          lastError: (err as Error)?.message,
        });
      }
    }
    return task;
  },

  async update(id, patch) {
    // One timestamp for the edit, used locally, sent to the server and
    // queued with the op — so a write that waits days in the outbox still
    // claims the moment it was made. See services/conditionalUpdate.ts.
    const updatedAt = new Date().toISOString();
    // A changed due date or plan is kept as a move (0066) — here, so every
    // path that moves a day records it: reschedule, batch, the form, a drag.
    const current = get().tasks.find((t) => t.id === id);
    const moves = current ? movesAfter(current, patch, updatedAt) : undefined;
    const edit = { ...patch, ...(moves && { moves }), updatedAt };
    const next = get().tasks.map((t) => (t.id === id ? { ...t, ...edit } : t));
    set({ tasks: next });
    persist(next);
    const uid = currentUserId();
    if (isSupabaseConfigured && uid) {
      try {
        await tasksService.update(id, edit);
      } catch (err) {
        // No row matched. If the server once confirmed this task, another
        // device deleted it: the edit is moot, and so is the local copy.
        if (isMissingRowError(err) && (await wasConfirmedByServer('tasks', id))) {
          get().forget(id);
          return;
        }
        // Otherwise its create never landed. Patching it can never succeed, so
        // push the whole local record instead. Without this a task created while
        // writes were failing stayed on one device forever, retrying an update
        // against a row that doesn't exist.
        if (isMissingRowError(err)) {
          const local = get().tasks.find((t) => t.id === id);
          if (local) {
            try {
              await tasksService.create(local);
              return;
            } catch (createErr) {
              useSyncQueue.getState().enqueue({
                entity: 'tasks',
                kind: 'create',
                recordId: id,
                userId: uid,
                payload: local as unknown as Record<string, unknown>,
                lastError: (createErr as Error)?.message,
              });
              return;
            }
          }
        }
        useSyncQueue.getState().enqueue({
          entity: 'tasks',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: edit as unknown as Record<string, unknown>,
          lastError: (err as Error)?.message,
        });
      }
    }
  },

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
    for (const id of ids) {
      const task = get().tasks.find((t) => t.id === id);
      // A repeat is on its own days already; it has no plan of its own.
      if (!task || isRecurring(task.recurrence) || task.plannedOn === date) continue;
      await get().update(id, { plannedOn: date, ...(task.someday && { someday: false }) });
    }
  },

  async setSomeday(ids, on) {
    for (const id of ids) {
      const task = get().tasks.find((t) => t.id === id);
      if (!task || isRecurring(task.recurrence) || !!task.someday === on) continue;
      await get().update(
        id,
        on
          ? {
              someday: true,
              ...(task.dueDate && { dueDate: undefined }),
              ...(task.plannedOn && { plannedOn: undefined }),
            }
          : { someday: false },
      );
    }
  },

  async reschedule(id, dueDate) {
    // `dueDate` undefined clears the date (handled via key-presence in the
    // service update). A date brings a parked task out of Someday.
    const task = get().tasks.find((t) => t.id === id);
    await get().update(id, { dueDate, ...(dueDate && task?.someday && { someday: false }) });
  },

  async reorder(orderedIds) {
    const position = new Map(orderedIds.map((id, i) => [id, i]));
    const now = new Date().toISOString();

    // Apply the whole reorder to local state in one commit so the list doesn't
    // visibly settle row-by-row, then persist each changed row individually
    // (there's no bulk endpoint, and per-row updates dedupe in the sync queue).
    const changed: { id: string; idx: number }[] = [];
    const next = get().tasks.map((t) => {
      const idx = position.get(t.id);
      if (idx === undefined || t.sortIndex === idx) return t;
      changed.push({ id: t.id, idx });
      return { ...t, sortIndex: idx, updatedAt: now };
    });
    if (changed.length === 0) return;
    set({ tasks: next });
    persist(next);

    const uid = currentUserId();
    if (!isSupabaseConfigured || !uid) return;
    for (const { id, idx } of changed) {
      try {
        await tasksService.update(id, { sortIndex: idx, updatedAt: now });
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'tasks',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: { sortIndex: idx, updatedAt: now },
        });
      }
    }
  },

  async remove(id) {
    const next = get().tasks.filter((t) => t.id !== id);
    set({ tasks: next });
    persist(next);
    // Tombstone first: until the server stops returning this row, a load would
    // otherwise merge it straight back in.
    noteDeletedLocally('tasks', id);
    const uid = currentUserId();
    if (isSupabaseConfigured && uid) {
      try {
        await tasksService.remove(id);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'tasks',
          kind: 'delete',
          recordId: id,
          userId: uid,
          payload: {},
        });
      }
    }
  },

  forget(id) {
    noteDeletedRemotely('tasks', id);
    if (!get().tasks.some((t) => t.id === id)) return;
    const next = get().tasks.filter((t) => t.id !== id);
    set({ tasks: next });
    persist(next);
  },

  async restore(task) {
    const next = [task, ...get().tasks.filter((t) => t.id !== task.id)];
    set({ tasks: next });
    persist(next);
    // Undo of a delete — lift the tombstone or the next load would re-remove it.
    noteRestored('tasks', task.id);
    const uid = currentUserId();
    if (isSupabaseConfigured && uid) {
      const queueRestore = () =>
        useSyncQueue.getState().enqueue({
          entity: 'tasks',
          kind: 'restore',
          recordId: task.id,
          userId: uid,
          payload: task as unknown as Record<string, unknown>,
        });
      // A delete that is still queued would otherwise run after this and
      // remove the task again; one already on the wire must land first.
      if (useSyncQueue.getState().withdrawDelete('tasks', task.id) === 'sending') {
        queueRestore();
        return;
      }
      try {
        await tasksService.create(task);
      } catch {
        queueRestore();
      }
    }
  },

  async completeMany(ids) {
    // Reuse the single-task path so recurring tasks still log an occurrence and
    // roll forward correctly; only act on tasks that are still open.
    for (const id of ids) {
      const task = get().tasks.find((t) => t.id === id);
      // Already done today is not open: toggling it would un-tick it.
      if (task && !task.completed && !isTaskDoneOn(task)) await get().toggle(id);
    }
  },

  async removeMany(ids) {
    const idSet = new Set(ids);
    const removed = get().tasks.filter((t) => idSet.has(t.id));
    if (removed.length === 0) return;
    const next = get().tasks.filter((t) => !idSet.has(t.id));
    set({ tasks: next });
    persist(next);
    for (const task of removed) noteDeletedLocally('tasks', task.id);
    const uid = currentUserId();
    if (!isSupabaseConfigured || !uid) return;
    for (const task of removed) {
      try {
        await tasksService.remove(task.id);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'tasks',
          kind: 'delete',
          recordId: task.id,
          userId: uid,
          payload: {},
        });
      }
    }
  },

  async rescheduleMany(ids, dueDate) {
    const idSet = new Set(ids);
    const now = new Date().toISOString();
    let changed = false;
    const unparked = new Set<string>();
    const moved = new Map<string, TaskMove[]>();
    const next = get().tasks.map((t) => {
      if (!idSet.has(t.id)) return t;
      changed = true;
      // Kept as a move, as a single reschedule is (0066).
      const moves = movesAfter(t, { dueDate }, now);
      if (moves) moved.set(t.id, moves);
      // A date brings a parked task out of Someday.
      if (dueDate && t.someday) {
        unparked.add(t.id);
        return { ...t, dueDate, someday: false, updatedAt: now };
      }
      return { ...t, dueDate, ...(moves && { moves }), updatedAt: now };
    });
    if (!changed) return;
    set({ tasks: next });
    persist(next);
    const uid = currentUserId();
    if (!isSupabaseConfigured || !uid) return;
    for (const id of ids) {
      const patch = {
        dueDate,
        ...(unparked.has(id) && { someday: false }),
        ...(moved.has(id) && { moves: moved.get(id) }),
        updatedAt: now,
      };
      try {
        await tasksService.update(id, patch);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'tasks',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: patch,
        });
      }
    }
  },
}));

// ── Selectors ────────────────────────────────────────────────────────────────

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

/** Open tasks whose dueDate is strictly today. */
export const selectDueToday = memoSelectorByDay(
  (s: TasksState) => s.tasks,
  (s: TasksState) => s.tasks.filter((t) => isTaskOpenOn(t) && t.dueDate === todayISO()),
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
