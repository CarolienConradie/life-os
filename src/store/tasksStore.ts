import { create } from 'zustand';

import { isDuplicateKeyError, isMissingRowError } from '@/services/pgErrors';
import { cache, StorageKeys } from '@/services/storage';
import { isSupabaseConfigured } from '@/services/supabase';
import {
  hydrateSyncLedger,
  noteDeletedLocally,
  noteRestored,
  noteSynced,
  reconcileDeletions,
} from '@/services/syncLedger';
import { enqueueMissingCreates, useSyncQueue } from '@/services/syncQueue';
import { tasksService } from '@/services/tasksService';
import type {
  ISODateString,
  Task,
  TaskCategory,
  TaskLogEntry,
  TaskOverride,
  TaskPriority,
  TaskRecurrence,
} from '@/types';
import {
  anchorDayFor,
  createId,
  fireCompletionFeedback,
  isRecurring,
  logForDate,
  mergeByUpdatedAt,
  nextOccurrence,
  normalizeTags,
  splitPending,
  todayISO,
} from '@/utils';

import { useAuthStore } from './authStore';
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
  tags?: string[];
  estimateMinutes?: number;
}

/** How far ahead to check for "next pending" roll-forward. */
const MAX_ROLL_GUARD = 60;

interface TasksState {
  tasks: Task[];
  loaded: boolean;
  load: () => Promise<void>;
  add: (input: NewTaskInput) => Promise<void>;
  update: (id: string, patch: Partial<Task>) => Promise<void>;
  toggle: (id: string) => Promise<void>;
  /** Log an occurrence for a recurring task: completed / skipped / missed. */
  logOccurrence: (
    id: string,
    date: ISODateString,
    status: TaskLogEntry['status'],
    note?: string,
  ) => Promise<void>;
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
  reschedule: (id: string, dueDate?: string) => Promise<void>;
  /**
   * Persist a hand-chosen order. `orderedIds` is the full visible list after the
   * drag; every id in it is assigned a dense `sortIndex` so the order survives
   * reload and sync. Tasks outside the list keep whatever index they had.
   */
  reorder: (orderedIds: string[]) => Promise<void>;
  remove: (id: string) => Promise<void>;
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

function userId(): string | null {
  return useAuthStore.getState().session?.user.id ?? useAuthStore.getState().profile?.id ?? null;
}

function persist(tasks: Task[]) {
  void cache.set(StorageKeys.tasks, tasks);
}

/**
 * Local-first task store. Mutations apply immediately to local state + cache,
 * then sync to Supabase in the background when configured. This keeps the UI
 * instant and fully usable offline.
 */
export const useTasksStore = create<TasksState>((set, get) => ({
  tasks: [],
  loaded: false,

  async load() {
    const cached = await cache.get<Task[]>(StorageKeys.tasks);
    if (cached) set({ tasks: cached, loaded: true });

    const uid = userId();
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
      // local-only task. It doesn't: an op that fails 8 times is *retired* and
      // dropped, so a spell of failing writes (a bad constraint, an outage)
      // orphaned those tasks permanently — they stayed on the device that made
      // them, with nothing left to push them, and no amount of retrying helped.
      // Reconciling on load makes the orphan self-healing instead of terminal.
      enqueueMissingCreates('tasks', pending, uid);
    } catch {
      set({ loaded: true });
    }
  },

  async add(input) {
    const uid = userId();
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
      recurrenceDays: input.recurrence === 'custom' ? input.recurrenceDays : undefined,
      // Capture the intended day-of-month up front, before any month can clamp it.
      recurrenceAnchorDay:
        input.recurrenceAnchorDay ?? anchorDayFor(input.recurrence, input.dueDate),
      tags: input.tags && input.tags.length > 0 ? normalizeTags(input.tags) : undefined,
      estimateMinutes: input.estimateMinutes,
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
        if (isDuplicateKeyError(err)) return;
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
  },

  async update(id, patch) {
    const next = get().tasks.map((t) =>
      t.id === id ? { ...t, ...patch, updatedAt: new Date().toISOString() } : t,
    );
    set({ tasks: next });
    persist(next);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await tasksService.update(id, patch);
      } catch (err) {
        // The row isn't on the server — its create never landed. Patching it
        // can never succeed, so push the whole local record instead. Without
        // this a task created while writes were failing stayed on one device
        // forever, retrying an update against a row that doesn't exist.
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
          payload: patch as unknown as Record<string, unknown>,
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

      let cursor = due;
      for (let guard = 0; guard < MAX_ROLL_GUARD; guard += 1) {
        const next = nextOccurrence(cursor, task.recurrence, task.recurrenceDays, anchor);
        if (next === cursor) break; // degenerate rule that can't advance
        cursor = next;
        if (cursor >= today) break; // reached the present — today stays pending
        if (!log.some((e) => e.date === cursor)) putStatus(cursor, 'missed');
      }

      const patch: Partial<Task> = {
        completionLog: log,
        dueDate: cursor,
        completed: false,
        completedAt: null,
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

  async logOccurrence(id, date, status, note) {
    const task = get().tasks.find((t) => t.id === id);
    if (!task || !isRecurring(task.recurrence)) return;

    const now = new Date().toISOString();
    const entry: TaskLogEntry = { date, status, completedAt: now };
    if (note) entry.note = note;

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

    // Determine the next pending date: roll forward from the logged date
    // past any dates that are already in the log.
    let cursor = date;
    let guard = 0;
    while (guard < MAX_ROLL_GUARD) {
      const logged = nextLog.find((e) => e.date === cursor);
      if (!logged) break;
      cursor = nextOccurrence(cursor, task.recurrence, task.recurrenceDays, anchor);
      guard++;
    }

    const patch: Partial<Task> = {
      completionLog: nextLog,
      dueDate: cursor,
      completed: false,
      completedAt: null,
    };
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
    await get().update(id, patch);
  },

  async reschedule(id, dueDate) {
    // `dueDate` undefined clears the date (handled via key-presence in the
    // service update).
    await get().update(id, { dueDate });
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

    const uid = userId();
    if (!isSupabaseConfigured || !uid) return;
    for (const { id, idx } of changed) {
      try {
        await tasksService.update(id, { sortIndex: idx });
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'tasks',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: { sortIndex: idx },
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
    const uid = userId();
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

  async restore(task) {
    const next = [task, ...get().tasks.filter((t) => t.id !== task.id)];
    set({ tasks: next });
    persist(next);
    // Undo of a delete — lift the tombstone or the next load would re-remove it.
    noteRestored('tasks', task.id);
    const uid = userId();
    if (isSupabaseConfigured && uid) {
      try {
        await tasksService.create(task);
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'tasks',
          kind: 'restore',
          recordId: task.id,
          userId: uid,
          payload: task as unknown as Record<string, unknown>,
        });
      }
    }
  },

  async completeMany(ids) {
    // Reuse the single-task path so recurring tasks still log an occurrence and
    // roll forward correctly; only act on tasks that are still open.
    for (const id of ids) {
      const task = get().tasks.find((t) => t.id === id);
      if (task && !task.completed) await get().toggle(id);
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
    const uid = userId();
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
    const next = get().tasks.map((t) => {
      if (!idSet.has(t.id)) return t;
      changed = true;
      return { ...t, dueDate, updatedAt: now };
    });
    if (!changed) return;
    set({ tasks: next });
    persist(next);
    const uid = userId();
    if (!isSupabaseConfigured || !uid) return;
    for (const id of ids) {
      try {
        await tasksService.update(id, { dueDate });
      } catch {
        useSyncQueue.getState().enqueue({
          entity: 'tasks',
          kind: 'update',
          recordId: id,
          userId: uid,
          payload: { dueDate },
        });
      }
    }
  },
}));

// ── Selectors ────────────────────────────────────────────────────────────────

/**
 * True when an occurrence was *actioned* today, whatever day it was for.
 *
 * Completing an overdue recurring task logs it at its due date (so history
 * stays honest — yesterday's laundry counts for yesterday) and rolls the due
 * date forward, which for a daily task lands on today. Without this check the
 * next occurrence reappeared in the same row the instant you ticked the last
 * one, so the tap looked like it had done nothing. Having dealt with a task
 * today, you shouldn't be asked for it again the same day.
 */
function actionedToday(task: Task): boolean {
  const today = todayISO();
  return !!task.completionLog?.some((e) => e.completedAt?.startsWith(today));
}

function notLoggedForToday(task: Task): boolean {
  const today = todayISO();
  // For recurring tasks, exclude if today's occurrence is already logged.
  if (task.completionLog?.some((e) => e.date === today)) return false;
  if (actionedToday(task)) return false;
  return !task.completed;
}

/** True when the task was completed today — non-recurring tasks via
 *  `completedAt`, recurring ones via a logged occurrence. */
export function isCompletedToday(task: Task): boolean {
  const today = todayISO();
  if (task.completionLog?.some((e) => e.date === today && e.status === 'completed')) return true;
  // A late catch-up still reads as "done today" on today's surfaces, even though
  // it is filed under the day it was due. See `actionedToday`.
  if (task.completionLog?.some((e) => e.status === 'completed' && e.completedAt?.startsWith(today)))
    return true;
  return !!task.completed && !!task.completedAt && task.completedAt.startsWith(today);
}

/** Open tasks due today OR earlier (overdue). Named for its usage in the
 *  Dashboard "Up next" queue where both belong. */
export const selectDueOrOverdue = memoSelectorByDay(
  (s: TasksState) => s.tasks,
  (s: TasksState) =>
    s.tasks.filter((t) => notLoggedForToday(t) && t.dueDate && t.dueDate <= todayISO()),
);

/** Open tasks whose dueDate is strictly today. */
export const selectDueToday = memoSelectorByDay(
  (s: TasksState) => s.tasks,
  (s: TasksState) => s.tasks.filter((t) => notLoggedForToday(t) && t.dueDate === todayISO()),
);

/** Open tasks whose dueDate is strictly before today. */
export const selectOverdue = memoSelectorByDay(
  (s: TasksState) => s.tasks,
  (s: TasksState) =>
    s.tasks.filter((t) => notLoggedForToday(t) && t.dueDate && t.dueDate < todayISO()),
);

/**
 * Tasks for the dashboard "Today's tasks" card: everything due today or overdue,
 * plus anything completed today (recurring tasks bump their due date forward on
 * completion, so they'd otherwise fall out). Completed ones demote to the bottom
 * so a finished day stays visible without burying what's still open.
 */
export const selectDashboardTasks = memoSelectorByDay(
  (s: TasksState) => s.tasks,
  (s: TasksState) => {
    const today = todayISO();
    const open: Task[] = [];
    const done: Task[] = [];
    for (const t of s.tasks) {
      if (isCompletedToday(t)) {
        done.push(t);
      } else if (t.dueDate && t.dueDate <= today && notLoggedForToday(t)) {
        open.push(t);
      }
    }
    return [...open, ...done];
  },
);

export const selectOpenTasks = memoSelector(
  (s: TasksState) => s.tasks,
  (s: TasksState) => s.tasks.filter((t) => !t.completed),
);
export const selectCompletedTasks = memoSelector(
  (s: TasksState) => s.tasks,
  (s: TasksState) => s.tasks.filter((t) => t.completed),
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
