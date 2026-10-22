import { useTasksStore } from '@/store/tasksStore';
import type {
  DailyStateCheckIn,
  DayContext,
  Habit,
  MoodCheckIn,
  MorningEntry,
  Reflection,
  RitualSkip,
  Routine,
  Task,
  UiEvent,
} from '@/types';

import { appDayService } from './appDayService';
import { setConflictPublisher, type SyncConflict, useConflictLog } from './conflictLog';
import { conflictsService } from './conflictsService';
import { dailyStateService } from './dailyStateService';
import { dayContextService } from './dayContextService';
import { habitsService } from './habitsService';
import { moodService } from './moodService';
import { morningService } from './morningService';
import { isConnectivityError, isDuplicateKeyError, isMissingRowError } from './pgErrors';
import { startRealtime, stopRealtime } from './realtimeSync';
import { reflectionService } from './reflectionService';
import { ritualSkipService } from './ritualSkipService';
import { routinesService } from './routinesService';
import { captureException } from './sentry';
import { isSupabaseConfigured } from './supabase';
import { wasConfirmedByServer } from './syncLedger';
import type { SyncEntity, SyncOp } from './syncQueue';
import { readyOps, useSyncQueue } from './syncQueue';
import { tasksService } from './tasksService';
import { uiEventsService } from './uiEventsService';

/**
 * Flushes the offline sync queue.
 *
 * The engine is a thin worker:
 *   1. `flush()` grabs every op that's due (nextAttemptAt <= now) for the
 *      current user.
 *   2. Each op is dispatched to the entity's service. On success, ack. On
 *      failure, schedule its next attempt using exponential backoff, capped
 *      at 30 minutes.
 *   3. `start(userId)` sets up a periodic tick + immediate flush.
 *
 * Not a full CRDT/OT stack — it's a durable outbox with LWW conflict handling
 * on read. Fine for single-user-multi-device, which is LifeOS's model.
 */

/**
 * The queue persists payloads as JSON, so by the time an op is replayed its
 * domain type has been erased to a plain record. Handlers therefore speak this
 * shape, and the two adapters below re-apply the concrete type in exactly one
 * place per entity — instead of an `any` at every call site, which is where a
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

/** Adapt a typed (id, patch) update service call to the erased payload. */
function patchOf<T>(fn: (id: string, patch: T) => Promise<unknown>) {
  return (id: string, payload: SyncPayload) => fn(id, payload as T);
}

const HANDLERS: Record<SyncEntity, EntityHandlers> = {
  tasks: {
    create: payloadOf<Task>((p) => tasksService.create(p)),
    // A queued patch for a row that never reached the server can never apply.
    // Fall back to creating it from the local copy, so a task stranded on one
    // device heals itself the next time the queue drains — but only if the
    // server never had it. A row the server once confirmed and no longer has
    // was deleted on another device, and re-creating it would undo that delete.
    update: patchOf<Partial<Task>>(async (id, p) => {
      try {
        return await tasksService.update(id, p);
      } catch (err) {
        if (!isMissingRowError(err)) throw err;
        const local = useTasksStore.getState().tasks.find((t) => t.id === id);
        if (!local || (await wasConfirmedByServer('tasks', id))) throw err;
        return await tasksService.create(local);
      }
    }),
    remove: (id) => tasksService.remove(id),
    restore: payloadOf<Task>((p) => tasksService.create(p)),
  },
  habits: {
    create: payloadOf<Habit>((p) => habitsService.create(p)),
    update: patchOf<Partial<Habit>>((id, p) => habitsService.update(id, p)),
    remove: (id) => habitsService.remove(id),
    restore: payloadOf<Habit>((p) => habitsService.create(p)),
  },
  routines: {
    create: payloadOf<Routine>((p) => routinesService.create(p)),
    update: patchOf<Partial<Routine>>((id, p) => routinesService.update(id, p)),
    remove: (id) => routinesService.remove(id),
    restore: payloadOf<Routine>((p) => routinesService.create(p)),
  },
  mood: {
    // Append-only: check-ins are created and (rarely) deleted, never patched.
    create: payloadOf<MoodCheckIn>((p) => moodService.create(p)),
    remove: (id) => moodService.remove(id),
    restore: payloadOf<MoodCheckIn>((p) => moodService.create(p)),
  },
  morning: {
    upsert: payloadOf<MorningEntry>((p) => morningService.upsert(p)),
  },
  reflection: {
    upsert: payloadOf<Reflection>((p) => reflectionService.upsert(p)),
  },
  // Upsert-only, keyed by (user, event_date, slot) rather than by id — see
  // dailyStateService.upsert().
  dailyState: {
    upsert: payloadOf<DailyStateCheckIn>((p) => dailyStateService.upsert(p)),
  },
  // Keyed by (user, date, ritual) rather than by id, so the delete path reads
  // the key off the payload instead of using `recordId` as a row id.
  ritualSkip: {
    upsert: payloadOf<RitualSkip>((p) => ritualSkipService.upsert(p)),
    remove: async (_id: string, payload: SyncPayload) => {
      const p = payload as unknown as RitualSkip;
      return ritualSkipService.remove(p.userId, p.date, p.ritual);
    },
  },
  // Keyed by (user, date), and every write is a database function so the
  // merge rule (earliest open, latest open, earliest closing) is the server's
  // rather than a client's — see appDayService. Replaying any of the three is a
  // no-op when it has already landed, which is what makes them safe in a queue.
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
  dayContext: {
    create: payloadOf<DayContext>((p) => dayContextService.create(p)),
    update: patchOf<Partial<DayContext>>((id, p) => dayContextService.update(id, p)),
    remove: (id) => dayContextService.remove(id),
    restore: payloadOf<DayContext>((p) => dayContextService.create(p)),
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

// Backoff schedule (ms), capped at 30 minutes for very stale ops — anything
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
 * discard every queued write after about 80 minutes offline — or after eight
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
 * PostgREST error (PGRST116) for a `.single()` write that matched no rows:
 * "Cannot coerce the result to a single JSON object" (details: "The result
 * contains 0 rows"). For an outbox replay this is a no-op, not a failure:
 *   - update → the row is already gone server-side (deleted on another device,
 *     or its create never landed). No retry can ever match it, and LWW-on-read
 *     lets the next pull clear the local phantom.
 *   - create / restore / upsert → the write landed but nothing was returned
 *     (inserts are idempotent because ids are client-generated). The data is
 *     safe on the server, so ack rather than retry until retirement.
 * Retrying a 0-row write pins the sync indicator to an error the user can't
 * clear, so these are treated as success.
 */
function isNoop(error: string): boolean {
  return error.includes('Cannot coerce the result to a single JSON object');
}

async function runOne(op: SyncOp): Promise<{ ok: true } | { ok: false; error: string }> {
  const handlers = HANDLERS[op.entity];
  // An op queued for an entity the app no longer has — a feature removed while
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
      // Unknown handler for this entity/kind combination — permanently
      // unrunnable, so it's retired immediately rather than looped forever.
      return { ok: false, error: `no handler for ${op.entity}/${op.kind}` };
    }
    return { ok: true };
  } catch (err) {
    // Services throw Errors, but a rejection can be anything — including null,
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

let flushInFlight: Promise<void> | null = null;

/**
 * Attempt every due op for `userId`. Coalesces overlapping calls — if a flush
 * is already running, callers get its promise back rather than starting a
 * second one that would race the queue.
 *
 * Pass `force = true` to bypass the backoff schedule and retry *all* pending
 * ops for the user immediately. This is used when the user taps the sync
 * indicator — they're saying "try again now" regardless of backoff.
 */
export function flush(userId: string, force = false): Promise<void> {
  if (!isSupabaseConfigured) return Promise.resolve();
  if (flushInFlight) return flushInFlight;
  flushInFlight = (async () => {
    if (force) {
      useSyncQueue.getState().retryAll(userId);
    }
    const ops = readyOps(useSyncQueue.getState().ops, userId);
    if (ops.length === 0) return;
    for (const op of ops) {
      useSyncQueue.getState().markInFlight(op.id);
      let result: Awaited<ReturnType<typeof runOne>>;
      try {
        result = await runOne(op);
      } finally {
        useSyncQueue.getState().markInFlight(null);
      }
      if (result.ok) {
        useSyncQueue.getState().ack(op.id);
        continue;
      }

      const attempts = op.attempts + 1;

      if (isPermanent(result.error)) {
        // Nothing can ever run it — no handler, or a feature that no longer
        // exists — so there is nothing to offer another try for. Drop it.
        useSyncQueue.getState().ack(op.id);
        captureException(new Error(`sync ${op.entity} ${op.kind} dropped: ${result.error}`), {
          opId: op.id,
          entity: op.entity,
          kind: op.kind,
          recordId: op.recordId,
        });
        continue;
      }

      const counts = !isConnectivityError(result.error);
      const failures = (op.failures ?? 0) + (counts ? 1 : 0);

      if (failures >= MAX_FAILURES) {
        useSyncQueue.getState().retire(op.id, result.error);
        captureException(
          new Error(`sync ${op.entity} ${op.kind} set aside after ${failures}: ${result.error}`),
          {
            opId: op.id,
            entity: op.entity,
            kind: op.kind,
            recordId: op.recordId,
            failures,
            retired: true,
          },
        );
        continue;
      }

      useSyncQueue.getState().fail(op.id, result.error, scheduleFor(attempts), counts);
      // Send only the *first* failure of a given op to Sentry so a persistent
      // failure doesn't spam the project once per tick.
      if (op.attempts === 0) {
        captureException(new Error(`sync ${op.entity} ${op.kind} failed: ${result.error}`), {
          opId: op.id,
          entity: op.entity,
          kind: op.kind,
          recordId: op.recordId,
        });
      }
    }
  })().finally(() => {
    flushInFlight = null;
  });
  return flushInFlight;
}

let tickHandle: ReturnType<typeof setInterval> | null = null;

/**
 * Start the periodic flush loop for `userId`. Idempotent — calling twice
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

export const syncEngine = { flush, start, stop };
