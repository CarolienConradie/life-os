import { dailyStateEntries } from '@/store/dailyStateStore';
import { dayContextRecords } from '@/store/dayContextStore';
import { type EntrySlice, sendEntry } from '@/store/dayEntrySync';
import { habitRecords } from '@/store/habitsStore';
import { moodRecords } from '@/store/moodCheckInStore';
import { morningEntries } from '@/store/morningStore';
import { createRow, type EditableSlice, type RecordSlice, sendEdit } from '@/store/recordSync';
import { reflectionEntries } from '@/store/reflectionStore';
import { sendSkip, sendUnskip } from '@/store/ritualSkipStore';
import { routineRecords } from '@/store/routinesStore';
import { taskRecords } from '@/store/tasksStore';
import type { RitualSkip, UiEvent } from '@/types';

import { appDayService } from './appDayService';
import { setConflictPublisher, type SyncConflict, useConflictLog } from './conflictLog';
import { conflictsService } from './conflictsService';
import { isConnectivityError, isDuplicateKeyError, isMissingRowError } from './pgErrors';
import { startRealtime, stopRealtime } from './realtimeSync';
import { captureException } from './sentry';
import { isSupabaseConfigured } from './supabase';
import type { RecordKey, SyncEntity, SyncOp } from './syncQueue';
import { readyOps, useSyncQueue } from './syncQueue';
import { uiEventsService } from './uiEventsService';

/**
 * Sends what is in the outbox. Nothing else in the app writes a record to the
 * server.
 *
 *   1. `send(record)` sends one record's waiting ops, in order. A store calls it
 *      right after queueing a write (`commitWrite`).
 *   2. `flush()` does the same for every record with an op that's due
 *      (nextAttemptAt <= now): whatever the first try did not settle.
 *   3. `start(userId)` sets up a periodic tick + immediate flush.
 *
 * On success an op is acked. On failure its next attempt is scheduled using
 * exponential backoff, capped at 30 minutes.
 *
 * Not a full CRDT/OT stack: it's a durable outbox with LWW conflict handling
 * on read. Fine for single-user-multi-device, which is LifeOS's model.
 */

/**
 * The queue persists payloads as JSON, so by the time an op is replayed its
 * domain type has been erased to a plain record. Handlers therefore speak this
 * shape, and the two adapters below re-apply the concrete type in exactly one
 * place per entity, instead of an `any` at every call site, which is where a
 * wrong payload would otherwise turn into a silent server-side failure.
 */
type SyncPayload = Record<string, unknown>;

type EntityHandlers = {
  create?: (payload: SyncPayload) => Promise<unknown>;
  update?: (id: string, payload: SyncPayload) => Promise<unknown>;
  /** `payload` is passed for entities whose delete is keyed by a natural key
   *  rather than a row id (ritualSkip). Id-keyed handlers ignore it. */
  remove?: (id: string, payload: SyncPayload) => Promise<unknown>;
  restore?: (payload: SyncPayload) => Promise<unknown>;
  /** For "one-per-day" upsert-only services (morning, reflection, daily state). */
  upsert?: (payload: SyncPayload) => Promise<unknown>;
};

/** Adapt a typed create/upsert/restore service call to the erased payload. */
function payloadOf<T>(fn: (payload: T) => Promise<unknown>) {
  return (payload: SyncPayload) => fn(payload as T);
}

type AnyRecord = { id: string };

/**
 * How a slice whose records have an id is sent.
 *
 * Takes a function for the slice: the stores import this module, so while the
 * modules load the slice can still be undefined.
 */
function addOnly<T extends AnyRecord>(slice: () => RecordSlice<T>): EntityHandlers {
  return {
    create: payloadOf<T>((p) => createRow(slice(), p)),
    remove: (id) => slice().service().remove(id),
    restore: payloadOf<T>((p) => createRow(slice(), p)),
  };
}

function editable<T extends AnyRecord>(slice: () => EditableSlice<T>): EntityHandlers {
  return {
    ...addOnly(slice),
    update: (id, payload) => sendEdit(slice(), id, payload as Partial<T>),
  };
}

function savedByDay<T extends AnyRecord>(slice: () => EntrySlice<T>): EntityHandlers {
  return { upsert: payloadOf<T>((p) => sendEntry(slice(), p)) };
}

/** How every write reaches the server, the first time and any time after. */
const HANDLERS: Record<SyncEntity, EntityHandlers> = {
  tasks: editable(() => taskRecords),
  habits: editable(() => habitRecords),
  routines: editable(() => routineRecords),
  mood: addOnly(() => moodRecords),
  dayContext: editable(() => dayContextRecords),
  morning: savedByDay(() => morningEntries),
  reflection: savedByDay(() => reflectionEntries),
  dailyState: savedByDay(() => dailyStateEntries),
  // Keyed by (user, date, ritual) rather than by id, so the delete path reads
  // the key off the payload instead of using `recordId` as a row id.
  ritualSkip: {
    upsert: payloadOf<RitualSkip>((p) => sendSkip(p)),
    remove: (_id, payload) => sendUnskip(payload as unknown as RitualSkip),
  },
  // Keyed by (user, date), and every write is a database function so the
  // merge rule (earliest open, latest open, earliest closing) is the server's
  // rather than a client's, see appDayService. Replaying any of the three is a
  // no-op when it has already landed, which is what makes them safe in a queue.
  // Nothing closes or reopens a day any more; those two stay for a device that
  // still has one waiting to send.
  appDay: {
    upsert: async (payload: SyncPayload) => {
      const p = payload as { date: string; at: string };
      return appDayService.recordOpen(p.date, p.at);
    },
    update: async (_id: string, payload: SyncPayload) => {
      const p = payload as { date: string; at: string };
      return appDayService.close(p.date, p.at);
    },
    remove: async (_id: string, payload: SyncPayload) => {
      const p = payload as { date: string };
      return appDayService.reopen(p.date);
    },
  },
  // Create only. A conflict is a thing that happened; it is never edited, and
  // settling one is an `update` to `resolved_at` that the screen sends directly
  // because the user is online and looking at it when they do.
  conflict: {
    create: payloadOf<SyncConflict>((p) => conflictsService.publish(p)),
  },
  // Append-only, and batched: one op is many events (`syncQueue.append`), sent
  // as one request. Events already on the server are skipped, not refused.
  uiEvents: {
    create: payloadOf<{ items: UiEvent[] }>((p) => uiEventsService.insert(p.items)),
  },
};

// Backoff schedule (ms), capped at 30 minutes for very stale ops: anything
// longer wastes battery for no realistic recovery gain.
//
// Indexed by the *attempt number*, which `flush` derives as `op.attempts + 1`
// and is therefore 1-based: the first failure reads index 1 and waits 5s. Slot 0
// is unreachable. It is kept rather than removed because dropping it would shift
// every real step down one and silently turn that first retry into 15s; it used
// to hold `1_000`, which read like a live first step and made
// docs/architecture.md claim a 1s retry that never happened. The schedule is
// pinned by a test in syncEngine.test.ts so the docs cannot drift from it again.
const UNREACHABLE_SLOT_0 = 0;
const BACKOFF_MS = [
  UNREACHABLE_SLOT_0,
  5_000,
  15_000,
  60_000,
  5 * 60_000,
  15 * 60_000,
  30 * 60_000,
];

function scheduleFor(attempts: number): number {
  const step = BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)]!;
  return Date.now() + step;
}

/**
 * How many times the server may refuse an op before it is set aside.
 *
 * Only refusals count. A lost connection never does: being offline for a day is
 * the case a local-first app exists for, and counting those failures used to
 * discard every queued write after about 80 minutes offline, or after eight
 * taps on "try again". Eight refusals from a server that *was* reachable means
 * the failure is structural (schema mismatch, deleted parent row, malformed
 * payload), so the op moves to the queue's set-aside list, where the sync chip
 * can show it and offer another try, instead of pinning the chip to an error.
 */
const MAX_FAILURES = 8;

/** A failure that will never succeed on retry, no matter how long we wait. */
function isPermanent(error: string): boolean {
  return /no handler for|retired entity/i.test(error);
}

/**
 * A write that landed but came back with no row (see `isMissingRowError`).
 * Inserts are safe to call done: ids are made on the device, so the row that is
 * there is this one. Edits to a row the server does not have never get here;
 * `sendEdit` settles those.
 */
function isNoop(error: string): boolean {
  return isMissingRowError(new Error(error));
}

async function runOne(op: SyncOp): Promise<{ ok: true } | { ok: false; error: string }> {
  const handlers = HANDLERS[op.entity];
  // An op queued for an entity the app no longer has: a feature removed while
  // its writes were still offline. There is nothing left to send it to, so it
  // is retired rather than retried against a missing handler.
  if (!handlers) return { ok: false, error: `retired entity ${op.entity}` };
  try {
    if (op.kind === 'create' && handlers.create) await handlers.create(op.payload);
    else if (op.kind === 'update' && handlers.update)
      await handlers.update(op.recordId, op.payload);
    else if (op.kind === 'delete' && handlers.remove)
      await handlers.remove(op.recordId, op.payload);
    else if (op.kind === 'restore' && handlers.restore) await handlers.restore(op.payload);
    else if (op.kind === 'upsert' && handlers.upsert) await handlers.upsert(op.payload);
    else {
      // Unknown handler for this entity/kind combination: permanently
      // unrunnable, so it's retired immediately rather than looped forever.
      return { ok: false, error: `no handler for ${op.entity}/${op.kind}` };
    }
    return { ok: true };
  } catch (err) {
    // Services throw Errors, but a rejection can be anything, including null,
    // which used to throw here and abort every op still waiting in this flush.
    const raw = (err as { message?: unknown } | null | undefined)?.message;
    const message = typeof raw === 'string' ? raw : typeof err === 'string' ? err : 'unknown';
    if (isNoop(message)) return { ok: true };
    // A create whose row already exists has reached its goal. Ids are
    // client-generated, so replaying an insert that already landed is a no-op
    // rather than a conflict to retry.
    if (
      (op.kind === 'create' || op.kind === 'restore' || op.kind === 'upsert') &&
      isDuplicateKeyError(err)
    ) {
      return { ok: true };
    }
    return { ok: false, error: message };
  }
}

/**
 * Send one claimed op and settle it in the outbox. False when it is still there,
 * to be tried again later.
 */
async function attempt(op: SyncOp): Promise<boolean> {
  const queue = useSyncQueue.getState();
  const result = await runOne(op);
  if (result.ok) {
    queue.ack(op.id);
    return true;
  }
  const about = { opId: op.id, entity: op.entity, kind: op.kind, recordId: op.recordId };

  if (isPermanent(result.error)) {
    // Nothing can ever run it (no handler, or a feature that no longer
    // exists) so there is nothing to offer another try for. Drop it.
    queue.ack(op.id);
    captureException(new Error(`sync ${op.entity} ${op.kind} dropped: ${result.error}`), about);
    return true;
  }

  const counts = !isConnectivityError(result.error);
  const failures = (op.failures ?? 0) + (counts ? 1 : 0);

  if (failures >= MAX_FAILURES) {
    queue.retire(op.id, result.error);
    captureException(
      new Error(`sync ${op.entity} ${op.kind} set aside after ${failures}: ${result.error}`),
      { ...about, failures, retired: true },
    );
    return true;
  }

  queue.fail(op.id, result.error, scheduleFor(op.attempts + 1), counts);
  // Send only the *first* failure of a given op to Sentry so a persistent
  // failure doesn't spam the project once per tick.
  if (op.attempts === 0) {
    captureException(new Error(`sync ${op.entity} ${op.kind} failed: ${result.error}`), about);
  }
  return false;
}

/**
 * Send what is waiting for one record, oldest first, until none is left or one
 * has to be tried again. Does nothing while another call is sending for the same
 * record: that one carries on to whatever has been added since.
 *
 * Ignores the backoff. A flush only gets here for a record that is due, and a
 * new change by the user is a reason to try now.
 */
async function send(record: RecordKey): Promise<void> {
  for (;;) {
    const op = useSyncQueue.getState().claim(record);
    if (!op || !(await attempt(op))) return;
  }
}

let flushInFlight: Promise<void> | null = null;

/**
 * Attempt every due op for `userId`. Coalesces overlapping calls, if a flush
 * is already running, callers get its promise back rather than starting a
 * second one that would race the queue.
 *
 * Pass `force = true` to bypass the backoff schedule and retry *all* pending
 * ops for the user immediately. This is used when the user taps the sync
 * indicator: they're saying "try again now" regardless of backoff.
 */
export function flush(userId: string, force = false): Promise<void> {
  if (!isSupabaseConfigured) return Promise.resolve();
  if (flushInFlight) return flushInFlight;
  flushInFlight = (async () => {
    if (force) {
      useSyncQueue.getState().retryAll(userId);
    }
    for (const op of readyOps(useSyncQueue.getState().ops, userId)) await send(op);
  })().finally(() => {
    flushInFlight = null;
  });
  return flushInFlight;
}

let tickHandle: ReturnType<typeof setInterval> | null = null;

/**
 * Start the periodic flush loop for `userId`. Idempotent: calling twice
 * cancels the previous tick before starting the new one.
 *
 * Cadence: every 10 seconds. That's frequent enough that a good connection
 * feels instant, slow enough that a stuck queue doesn't drain battery.
 */
export function start(userId: string) {
  stop();
  // How a recorded conflict reaches the other devices. Set here because this is
  // the module that owns the outbox; `conflictLog` deliberately does not import
  // it, since `conditionalUpdate` already imports `conflictLog`.
  setConflictPublisher((conflict) => {
    useSyncQueue.getState().enqueue({
      entity: 'conflict',
      kind: 'create',
      recordId: conflict.id,
      userId: conflict.userId,
      payload: conflict as unknown as Record<string, unknown>,
    });
  });
  // Before the first flush, because a flush is what discovers a lost race and
  // `conflictLog.persist` is a no-op until the stored history has loaded.
  void useConflictLog.getState().hydrate();
  // And what other devices have published, so a race this one won still shows
  // the version it never saw.
  void useConflictLog.getState().loadShared(userId);
  void useSyncQueue
    .getState()
    .hydrate()
    .then(() => void flush(userId));
  tickHandle = setInterval(() => void flush(userId), 10_000);
  startRealtime(userId);
}

export function stop() {
  if (tickHandle !== null) {
    clearInterval(tickHandle);
    tickHandle = null;
  }
  stopRealtime();
}

export const syncEngine = { send, flush, start, stop };
