import { useTasksStore } from '@/store/tasksStore';
import type {
  CoreValue,
  DailyStateCheckIn,
  DayContext,
  Goal,
  Habit,
  MoodCheckIn,
  MorningEntry,
  PeriodEntry,
  Reflection,
  RitualSkip,
  Routine,
  Task,
  WellnessCheckIn,
} from '@/types';

import { cycleService } from './cycleService';
import { dailyStateService } from './dailyStateService';
import { dayContextService } from './dayContextService';
import { goalsService } from './goalsService';
import { habitsService } from './habitsService';
import { moodService } from './moodService';
import { morningService } from './morningService';
import { isDuplicateKeyError, isMissingRowError } from './pgErrors';
import { startRealtime, stopRealtime } from './realtimeSync';
import { reflectionService } from './reflectionService';
import { ritualSkipService } from './ritualSkipService';
import { routinesService } from './routinesService';
import { captureException } from './sentry';
import { isSupabaseConfigured } from './supabase';
import type { SyncEntity, SyncOp } from './syncQueue';
import { readyOps, useSyncQueue } from './syncQueue';
import { tasksService } from './tasksService';
import { valuesService } from './valuesService';
import { wellnessService } from './wellnessService';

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
  /** For "one-per-day" upsert-only services (morning, reflection, wellness). */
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
    // device heals itself the next time the queue drains.
    update: patchOf<Partial<Task>>(async (id, p) => {
      try {
        return await tasksService.update(id, p);
      } catch (err) {
        if (!isMissingRowError(err)) throw err;
        const local = useTasksStore.getState().tasks.find((t) => t.id === id);
        if (!local) throw err;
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
  goals: {
    create: payloadOf<Goal>((p) => goalsService.create(p)),
    update: patchOf<Partial<Goal>>((id, p) => goalsService.update(id, p)),
    remove: (id) => goalsService.remove(id),
    restore: payloadOf<Goal>((p) => goalsService.create(p)),
  },
  values: {
    create: payloadOf<CoreValue>((p) => valuesService.create(p)),
    update: patchOf<Partial<CoreValue>>((id, p) => valuesService.update(id, p)),
    remove: (id) => valuesService.remove(id),
    restore: payloadOf<CoreValue>((p) => valuesService.create(p)),
  },
  cycle: {
    create: payloadOf<PeriodEntry>((p) => cycleService.create(p)),
    update: patchOf<Partial<PeriodEntry>>((id, p) => cycleService.update(id, p)),
    remove: (id) => cycleService.remove(id),
    restore: payloadOf<PeriodEntry>((p) => cycleService.create(p)),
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
  wellness: {
    upsert: payloadOf<WellnessCheckIn>((p) => wellnessService.upsert(p)),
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
  dayContext: {
    create: payloadOf<DayContext>((p) => dayContextService.create(p)),
    update: patchOf<Partial<DayContext>>((id, p) => dayContextService.update(id, p)),
    remove: (id) => dayContextService.remove(id),
    restore: payloadOf<DayContext>((p) => dayContextService.create(p)),
  },
};

// Backoff schedule (ms). Index = op.attempts. Capped at 30 minutes for very
// stale ops — anything longer wastes battery for no realistic recovery gain.
const BACKOFF_MS = [1_000, 5_000, 15_000, 60_000, 5 * 60_000, 15 * 60_000, 30 * 60_000];

function scheduleFor(attempts: number): number {
  const step = BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)]!;
  return Date.now() + step;
}

/**
 * How many times an op may fail before it's dropped from the queue.
 *
 * With the backoff schedule above, 8 attempts spans roughly an hour and a half
 * of real retrying — comfortably past any transient outage. Beyond that the
 * failure is structural (schema mismatch, deleted parent row, malformed
 * payload) and retrying forever just pins the sync indicator to a permanent
 * error the user cannot clear.
 */
const MAX_ATTEMPTS = 8;

/** A failure that will never succeed on retry, no matter how long we wait. */
function isPermanent(error: string): boolean {
  return /no handler for/i.test(error);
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
    const message = (err as Error).message ?? 'unknown';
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
      const result = await runOne(op);
      if (result.ok) {
        useSyncQueue.getState().ack(op.id);
        continue;
      }

      const attempts = op.attempts + 1;
      const retire = isPermanent(result.error) || attempts >= MAX_ATTEMPTS;

      if (retire) {
        // Drop it. A poison op that can never land would otherwise re-run every
        // 30 minutes for the life of the install and permanently pin the sync
        // indicator to an error the user has no way to clear.
        useSyncQueue.getState().ack(op.id);
        captureException(
          new Error(`sync ${op.entity} ${op.kind} retired after ${attempts}: ${result.error}`),
          {
            opId: op.id,
            entity: op.entity,
            kind: op.kind,
            recordId: op.recordId,
            attempts,
            retired: true,
          },
        );
        continue;
      }

      useSyncQueue.getState().fail(op.id, result.error, scheduleFor(attempts));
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
