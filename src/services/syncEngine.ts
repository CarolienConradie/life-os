import { cycleService } from './cycleService';
import { goalsService } from './goalsService';
import { habitsService } from './habitsService';
import { morningService } from './morningService';
import { reflectionService } from './reflectionService';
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

type EntityHandlers = {
  create?: (payload: any) => Promise<unknown>;
  update?: (id: string, payload: any) => Promise<unknown>;
  remove?: (id: string) => Promise<unknown>;
  restore?: (payload: any) => Promise<unknown>;
  /** For "one-per-day" upsert-only services (morning, reflection, wellness). */
  upsert?: (payload: any) => Promise<unknown>;
};

const HANDLERS: Record<SyncEntity, EntityHandlers> = {
  tasks: {
    create: (p) => tasksService.create(p),
    update: (id, p) => tasksService.update(id, p),
    remove: (id) => tasksService.remove(id),
    restore: (p) => tasksService.create(p),
  },
  habits: {
    create: (p) => habitsService.create(p),
    update: (id, p) => habitsService.update(id, p),
    remove: (id) => habitsService.remove(id),
    restore: (p) => habitsService.create(p),
  },
  routines: {
    create: (p) => routinesService.create(p),
    update: (id, p) => routinesService.update(id, p),
    remove: (id) => routinesService.remove(id),
    restore: (p) => routinesService.create(p),
  },
  goals: {
    create: (p) => goalsService.create(p),
    update: (id, p) => goalsService.update(id, p),
    remove: (id) => goalsService.remove(id),
    restore: (p) => goalsService.create(p),
  },
  values: {
    create: (p) => valuesService.create(p),
    update: (id, p) => valuesService.update(id, p),
    remove: (id) => valuesService.remove(id),
    restore: (p) => valuesService.create(p),
  },
  cycle: {
    create: (p) => cycleService.create(p),
    update: (id, p) => cycleService.update(id, p),
    remove: (id) => cycleService.remove(id),
    restore: (p) => cycleService.create(p),
  },
  morning: {
    upsert: (p) => morningService.upsert(p),
  },
  reflection: {
    upsert: (p) => reflectionService.upsert(p),
  },
  wellness: {
    upsert: (p) => wellnessService.upsert(p),
  },
};

// Backoff schedule (ms). Index = op.attempts. Capped at 30 minutes for very
// stale ops — anything longer wastes battery for no realistic recovery gain.
const BACKOFF_MS = [1_000, 5_000, 15_000, 60_000, 5 * 60_000, 15 * 60_000, 30 * 60_000];

function scheduleFor(attempts: number): number {
  const step = BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)]!;
  return Date.now() + step;
}

async function runOne(op: SyncOp): Promise<{ ok: true } | { ok: false; error: string }> {
  const handlers = HANDLERS[op.entity];
  try {
    if (op.kind === 'create' && handlers.create) await handlers.create(op.payload);
    else if (op.kind === 'update' && handlers.update)
      await handlers.update(op.recordId, op.payload);
    else if (op.kind === 'delete' && handlers.remove) await handlers.remove(op.recordId);
    else if (op.kind === 'restore' && handlers.restore) await handlers.restore(op.payload);
    else if (op.kind === 'upsert' && handlers.upsert) await handlers.upsert(op.payload);
    else {
      // Unknown handler for this entity/kind combination — treat as a
      // permanent failure so the op is retired rather than looped forever.
      return { ok: false, error: `no handler for ${op.entity}/${op.kind}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message ?? 'unknown' };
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
      } else {
        useSyncQueue.getState().fail(op.id, result.error, scheduleFor(op.attempts + 1));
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
}

export function stop() {
  if (tickHandle !== null) {
    clearInterval(tickHandle);
    tickHandle = null;
  }
}

export const syncEngine = { flush, start, stop };
