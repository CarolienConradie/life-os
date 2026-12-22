import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';
import { create } from 'zustand';

import { createId } from '@/utils/id';

/**
 * Durable outbox: every write on its way to Supabase, until the server has it.
 *
 * Every mutation the app performs is applied locally + cached instantly, and
 * *queued* here before it is sent. Usually it is gone again a moment later. What
 * does not land (offline, transient 5xx, auth blip) stays and is retried by the
 * sync engine on a backoff schedule.
 *
 * Queued first, not on failure, because a write can also get no answer at all:
 * the app is closed while it is on the wire. It is then still here on the next
 * launch, and is sent again.
 *
 * So **anything waiting here may already have arrived**. Sending it again must
 * change nothing, and dropping it does not mean the server never saw it.
 *
 * Persisted under its own key, not with the feature caches, so signing out
 * (which calls `cache.clearAll()`) does not throw away writes that never
 * reached the server. They are kept, not replayed blindly: every op carries the
 * `userId` that queued it, and a flush only sends the current user's. Signing
 * in as someone else therefore leaves the previous account's unsent work alone
 * rather than posting it to the new one.
 *
 * No PII lives here beyond what the domain payload itself contains — the same
 * trust boundary as AsyncStorage generally. `signOutConfirmation` is what tells
 * the user how many writes are outstanding before they sign out.
 */

export type SyncEntity =
  | 'tasks'
  | 'habits'
  | 'routines'
  | 'morning'
  | 'reflection'
  | 'mood'
  | 'dailyState'
  | 'ritualSkip'
  | 'dayContext'
  | 'appDay'
  /** Not a domain slice: the record of an edit last-write-wins discarded,
   *  published so another device can offer it back. Queued like any other
   *  write, so a conflict detected just as the connection drops is not lost. */
  | 'conflict'
  /** Not the user's writing either: how the app is used (`usageLog`). Queued in
   *  batches by `append`, many events to an op. */
  | 'uiEvents';

/**
 * Entities whose ops are the app's own record-keeping rather than something the
 * user wrote. They sync like the rest but are left out of what the sync chip
 * and the sign-out dialog count: a batch of usage events is held back on
 * purpose (see `append`), and a chip that is never empty stops meaning anything.
 */
const BOOKKEEPING = new Set<SyncEntity>(['uiEvents']);

/** Whether an op is a change the user made, and so counts as unsynced. */
export function isUserWrite(op: SyncOp): boolean {
  return !BOOKKEEPING.has(op.entity);
}

/**
 * Entities the app used to sync and no longer does. A device that was offline
 * when the feature was removed can still be holding ops for them; without this
 * they'd hydrate into a queue with no handler and retry until the end of time.
 * Kept as loose strings because they're deliberately no longer `SyncEntity`.
 */
const RETIRED_ENTITIES = new Set<string>([
  'journal',
  // Removed with the Goals, Values, Cycle and Wellness modules. A device that
  // was offline when they went can still be holding ops for them.
  'goals',
  'values',
  'cycle',
  'wellness',
]);

/** A ritual skip is keyed by its date and ritual, not a row id. */
const RITUAL_SKIP_KEY = /^\d{4}-\d{2}-\d{2}#(morning|midday|evening)$/;

/** An app-day row is keyed by its date alone. */
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Saved once a day, or once per part of it: `date`, or `date#slot`. */
const DAY_ENTITIES = new Set<SyncEntity>(['morning', 'reflection', 'dailyState']);
const DAY_KEY = /^\d{4}-\d{2}-\d{2}(#\w+)?$/;

/**
 * Whether a stored op's record id is one the server can accept.
 *
 * The uuid check exists for ops written before the uuid migration, which
 * Postgres would reject forever. Ritual skips never had a row id to check: their
 * key is `date#ritual`, so applying the uuid rule to them silently deleted
 * every skip recorded offline the next time the app launched.
 */
function hasValidRecordId(op: SyncOp): boolean {
  if (op.entity === 'ritualSkip') return RITUAL_SKIP_KEY.test(op.recordId);
  if (op.entity === 'appDay') return DATE_KEY.test(op.recordId);
  // Or by the entry's uuid, on an op queued before they were keyed by day.
  if (DAY_ENTITIES.has(op.entity) && DAY_KEY.test(op.recordId)) return true;
  return isValidUUID(op.recordId);
}

/**
 * Op kinds. `upsert` covers the "one-per-day" entities (morning, reflection,
 * wellness) whose service exposes a single upsert endpoint instead of split
 * create/update.
 */
export type SyncOpKind = 'create' | 'update' | 'delete' | 'restore' | 'upsert';

export interface SyncOp {
  id: string;
  entity: SyncEntity;
  kind: SyncOpKind;
  /** The record id in the local store — same id whether it's a client-generated
   *  optimistic id or a real server one. */
  recordId: string;
  /** userId of the account that queued this op. On sign-in we drop ops that
   *  don't belong to the current user. */
  userId: string;
  /** Shape depends on kind: create/restore hold the full record, update holds
   *  the patch, delete is empty. */
  payload: Record<string, unknown>;
  attempts: number;
  /** Failures the server actually returned. Unlike `attempts`, a lost
   *  connection does not add to this — only these count toward retirement. */
  failures?: number;
  createdAt: string;
  /** Milliseconds since epoch. Set by the engine after a failure to hold the
   *  op out of the next flush until this time has passed. */
  nextAttemptAt: number;
  /** The last error's message, kept for surface-in-UI + diagnostics. */
  lastError?: string;
}

/**
 * What a stored op has to look like to be worth replaying.
 *
 * Everything here arrives from AsyncStorage, which is only ever as trustworthy
 * as the last write to it: a build killed mid-write, a downgrade, an older
 * schema. `JSON.parse(...) as SyncOp[]` believed all of it, so one malformed
 * entry either threw inside `hydrate` — losing the whole queue, every unsent
 * change on the device, silently — or reached the engine missing fields it
 * dereferences. Parsing per op means a bad entry costs that one op.
 */
const storedOpSchema = z.object({
  id: z.string().min(1),
  entity: z.string().min(1),
  kind: z.enum(['create', 'update', 'delete', 'restore', 'upsert']),
  recordId: z.string().min(1),
  userId: z.string().min(1),
  payload: z.record(z.unknown()),
  attempts: z.number().int().min(0),
  failures: z.number().int().min(0).optional(),
  createdAt: z.string().min(1),
  nextAttemptAt: z.number(),
  lastError: z.string().optional(),
});

/** Ops from storage, minus anything malformed, retired, or unreplayable. */
function readStoredOps(raw: string | null): SyncOp[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const ops: SyncOp[] = [];
  for (const entry of parsed) {
    const result = storedOpSchema.safeParse(entry);
    if (!result.success) continue;
    const op = result.data as SyncOp;
    // Migration: drop ops with nanoid-style recordIds from before the UUID
    // migration (commit 3554444). PostgreSQL rejects non-UUID values in uuid
    // columns, so these ops would loop forever.
    if (!hasValidRecordId(op) || RETIRED_ENTITIES.has(op.entity)) continue;
    ops.push(op);
  }
  return ops;
}

const STORAGE_KEY = '@lifeos/sync-queue-v1';
const RETIRED_KEY = '@lifeos/sync-retired-v1';

/** How many set-aside ops are kept. Past this the oldest go, so a structural
 *  failure repeating for months cannot grow storage without bound. */
const MAX_RETIRED = 50;

type NewOp = Pick<SyncOp, 'entity' | 'kind' | 'recordId' | 'userId' | 'payload'>;

/** Which record an op is about. */
export type RecordKey = Pick<SyncOp, 'userId' | 'entity' | 'recordId'>;

/** The user is part of it: a day's entry has the same key in every account. */
function isFor(key: RecordKey) {
  return (op: RecordKey) =>
    op.recordId === key.recordId && op.entity === key.entity && op.userId === key.userId;
}

interface SyncQueueState {
  ops: SyncOp[];
  /** Ops the server refused often enough to stop retrying. Kept, not deleted:
   *  the change is still on this device, and the sync chip offers to try again. */
  retired: SyncOp[];
  /** Ids of the ops on the wire right now. `enqueue` must not merge into one or
   *  drop it: its payload is already sent, and it is removed by id once the
   *  server answers. In memory only, since closing the app ends every request. */
  sending: ReadonlySet<string>;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  /**
   * Take the next op of a record to send it. Null when there is none, or when one
   * is on the wire already: a record's ops go one at a time, oldest first. `ack`,
   * `fail` and `retire` each let the next one be taken.
   */
  claim: (record: RecordKey) => SyncOp | null;
  /** An undo is bringing this record back: drop any delete still waiting for it.
   *  One on the wire cannot be recalled, and the restore goes behind it. */
  withdrawDelete: (entity: SyncEntity, recordId: string) => void;
  /** Enqueue a new op. `id`, `attempts`, `createdAt`, and `nextAttemptAt` are
   *  filled in by the queue. A change to what is already waiting for the record
   *  joins it where that is safe: see "Enqueue dedupe rules" in docs/sync.md. */
  enqueue: (op: NewOp) => void;
  /**
   * Add one item to the user's open batch for an append-only entity, opening a
   * batch when there is none. A batch is one `create` op holding
   * `payload.items`; it is held out of the flush for `holdMs` after it opens,
   * and released as soon as it holds `maxItems`.
   */
  append: (
    entity: SyncEntity,
    userId: string,
    item: Record<string, unknown>,
    limits: { maxItems: number; holdMs: number },
  ) => void;
  /** Make a user's held batches due now, so the next flush sends them. */
  release: (entity: SyncEntity, userId: string) => void;
  /** Remove an op after it lands successfully. */
  ack: (opId: string) => void;
  /** Mark an op as failed and schedule its next attempt. Pass
   *  `countsTowardRetirement: false` for a lost connection. */
  fail: (
    opId: string,
    error: string,
    nextAttemptAt: number,
    countsTowardRetirement?: boolean,
  ) => void;
  /** Move an op out of the queue into the set-aside list. */
  retire: (opId: string, error: string) => void;
  /** Put a user's set-aside ops back in the queue for another round. */
  requeueRetired: (userId: string) => void;
  /** Wipe every op for a user (invoked on sign-out for that user). */
  clearForUser: (userId: string) => void;
  /** Reset `nextAttemptAt` to now for all ops of a user, bypassing backoff.
   *  Used when the user manually taps the sync indicator to retry. */
  retryAll: (userId: string) => void;
}

// Until the stored queue has loaded, a write would replace it with only what
// this session has queued so far — silently losing every op from last session.
// `hydrate` merges the two and writes once it lands.
function persist(ops: SyncOp[]) {
  if (!useSyncQueue.getState().hydrated) return;
  void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(ops)).catch(() => {});
}

function persistRetired(retired: SyncOp[]) {
  if (!useSyncQueue.getState().hydrated) return;
  void AsyncStorage.setItem(RETIRED_KEY, JSON.stringify(retired)).catch(() => {});
}

/** Keeps overlapping `hydrate` calls to a single read. */
let hydrating: Promise<void> | null = null;

function mergeById(stored: SyncOp[], current: SyncOp[]): SyncOp[] {
  const storedIds = new Set(stored.map((o) => o.id));
  return [...stored, ...current.filter((o) => !storedIds.has(o.id))];
}

function newOpId(): string {
  return `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** What a batch op from `append` holds. */
function itemsOf(op: SyncOp): unknown[] {
  return Array.isArray(op.payload.items) ? op.payload.items : [];
}

function without(sending: ReadonlySet<string>, opId: string): ReadonlySet<string> {
  return new Set([...sending].filter((id) => id !== opId));
}

export const useSyncQueue = create<SyncQueueState>((set, get) => ({
  ops: [],
  retired: [],
  sending: new Set(),
  hydrated: false,

  claim(record) {
    const next = get().ops.find(isFor(record));
    if (!next || get().sending.has(next.id)) return null;
    set({ sending: new Set(get().sending).add(next.id) });
    return next;
  },

  withdrawDelete(entity, recordId) {
    const { ops, sending } = get();
    const next = ops.filter(
      (o) =>
        o.entity !== entity || o.recordId !== recordId || o.kind !== 'delete' || sending.has(o.id),
    );
    if (next.length === ops.length) return;
    set({ ops: next });
    persist(next);
  },

  async hydrate() {
    if (get().hydrated) return;
    if (hydrating) return hydrating;
    hydrating = (async () => {
      try {
        const stored = readStoredOps(await AsyncStorage.getItem(STORAGE_KEY));
        const storedRetired = readStoredOps(await AsyncStorage.getItem(RETIRED_KEY));
        // Anything queued this session, before the read finished, goes after
        // the stored ops rather than in place of them.
        const ops = mergeById(stored, get().ops);
        const retired = mergeById(storedRetired, get().retired).slice(-MAX_RETIRED);
        set({ ops, retired, hydrated: true });
        persist(ops);
        persistRetired(retired);
      } catch {
        set({ hydrated: true });
      } finally {
        hydrating = null;
      }
    })();
    return hydrating;
  },

  enqueue(op) {
    // Normally the engine loads the queue at sign-in. A write can arrive first —
    // a cold start with no network — and must not wait for, or overwrite, it.
    if (!get().hydrated) void get().hydrate();
    const { ops, sending } = get();
    // One on the wire is out of reach: a change merged into it would be
    // acknowledged away with the old payload.
    const waiting = ops.filter((o) => isFor(op)(o) && !sending.has(o.id));
    const last = waiting.at(-1);

    let next: SyncOp[];
    if (last && last.kind === op.kind && (op.kind === 'update' || op.kind === 'upsert')) {
      // Patches add up. An upsert carries the whole entry, so it replaces.
      const payload = op.kind === 'update' ? { ...last.payload, ...op.payload } : op.payload;
      next = ops.map((o) => (o.id === last.id ? { ...o, payload } : o));
    } else {
      // A record that is going away needs nothing else sent. The delete itself is
      // always sent: its create may have arrived without our hearing of it.
      const moot = op.kind === 'delete' && waiting.some((o) => o.kind === 'create') ? waiting : [];
      next = [
        ...ops.filter((o) => !moot.includes(o)),
        {
          ...op,
          id: newOpId(),
          attempts: 0,
          createdAt: new Date().toISOString(),
          nextAttemptAt: Date.now(),
        },
      ];
    }
    set({ ops: next });
    persist(next);
  },

  append(entity, userId, item, { maxItems, holdMs }) {
    if (!get().hydrated) void get().hydrate();
    const now = Date.now();
    const { sending } = get();
    // Not one on the wire: what it carries is already sent. Nor one the server
    // has refused — a batch that will never land would take these with it. One
    // that only lost its connection is fine to grow: the service skips events
    // that landed, so the retry sends just the rest.
    const open = [...get().ops]
      .reverse()
      .find(
        (o) =>
          o.entity === entity &&
          o.userId === userId &&
          !sending.has(o.id) &&
          !o.failures &&
          itemsOf(o).length < maxItems,
      );

    let next: SyncOp[];
    if (open) {
      const items = [...itemsOf(open), item];
      const full = items.length >= maxItems && open.attempts === 0;
      next = get().ops.map((o) =>
        o.id === open.id
          ? {
              ...o,
              payload: { ...o.payload, items },
              ...(full && { nextAttemptAt: Math.min(o.nextAttemptAt, now) }),
            }
          : o,
      );
    } else {
      next = [
        ...get().ops,
        {
          id: newOpId(),
          entity,
          kind: 'create',
          // A batch is no record, but the queue keys and validates by one.
          recordId: createId(),
          userId,
          payload: { items: [item] },
          attempts: 0,
          createdAt: new Date().toISOString(),
          nextAttemptAt: maxItems <= 1 ? now : now + holdMs,
        },
      ];
    }
    set({ ops: next });
    persist(next);
  },

  release(entity, userId) {
    const now = Date.now();
    // Only batches still being held. One in backoff keeps its schedule.
    const held = (o: SyncOp) =>
      o.entity === entity && o.userId === userId && o.attempts === 0 && o.nextAttemptAt > now;
    if (!get().ops.some(held)) return;
    const next = get().ops.map((o) => (held(o) ? { ...o, nextAttemptAt: now } : o));
    set({ ops: next });
    persist(next);
  },

  ack(opId) {
    const next = get().ops.filter((o) => o.id !== opId);
    set({ ops: next, sending: without(get().sending, opId) });
    persist(next);
  },

  fail(opId, error, nextAttemptAt, countsTowardRetirement = true) {
    const next = get().ops.map((o) =>
      o.id === opId
        ? {
            ...o,
            attempts: o.attempts + 1,
            failures: (o.failures ?? 0) + (countsTowardRetirement ? 1 : 0),
            nextAttemptAt,
            lastError: error,
          }
        : o,
    );
    set({ ops: next, sending: without(get().sending, opId) });
    persist(next);
  },

  retire(opId, error) {
    const op = get().ops.find((o) => o.id === opId);
    if (!op) return;
    const ops = get().ops.filter((o) => o.id !== opId);
    const retired = [...get().retired, { ...op, lastError: error }].slice(-MAX_RETIRED);
    set({ ops, retired, sending: without(get().sending, opId) });
    persist(ops);
    persistRetired(retired);
  },

  requeueRetired(userId) {
    const now = Date.now();
    const back = get()
      .retired.filter((o) => o.userId === userId)
      .map((o) => ({ ...o, attempts: 0, failures: 0, nextAttemptAt: now }));
    if (back.length === 0) return;
    const retired = get().retired.filter((o) => o.userId !== userId);
    const ops = [...get().ops, ...back];
    set({ ops, retired });
    persist(ops);
    persistRetired(retired);
  },

  clearForUser(userId) {
    const next = get().ops.filter((o) => o.userId !== userId);
    const retired = get().retired.filter((o) => o.userId !== userId);
    set({ ops: next, retired });
    persist(next);
    persistRetired(retired);
  },

  retryAll(userId) {
    const now = Date.now();
    const next = get().ops.map((o) =>
      o.userId === userId && o.nextAttemptAt > now ? { ...o, nextAttemptAt: now } : o,
    );
    set({ ops: next });
    persist(next);
  },
}));

/**
 * Re-queue creates for records the server has never seen.
 *
 * A store's `load()` merges its cache with the remote list, and any local record
 * absent from that list is preserved — but preserving it is not the same as
 * *sending* it. If the original create failed and its queued op was lost (signed
 * out, storage cleared, or the record was created before sign-in so no op was
 * ever queued), the record lived on that one device forever: present on the
 * phone, missing on the desktop. Calling this from `load()` closes that hole.
 *
 * Records still carrying the placeholder `'local'` owner are re-stamped with the
 * real user id, or Postgres would reject the insert.
 *
 * Records whose id isn't a uuid are skipped: Postgres rejects them outright, so
 * queueing one produces an op that fails on every retry and parks an "invalid
 * uuid" error in the sync indicator forever. Callers should run
 * `rekeyLegacyIds` first so such records get a real id and do sync — this guard
 * is the backstop, not the mechanism.
 *
 * Ops already queued for a record are left alone, so this is safe to call on
 * every load.
 */
export function enqueueMissingCreates<T extends { id: string; userId?: string }>(
  entity: SyncEntity,
  pending: T[],
  userId: string,
): void {
  if (pending.length === 0) return;
  const queue = useSyncQueue.getState();
  const alreadyQueued = new Set(
    queue.ops.filter((o) => o.entity === entity).map((o) => o.recordId),
  );
  for (const record of pending) {
    if (alreadyQueued.has(record.id) || !isValidUUID(record.id)) continue;
    queue.enqueue({
      entity,
      kind: 'create',
      recordId: record.id,
      userId,
      payload: { ...record, userId } as unknown as Record<string, unknown>,
    });
  }
}

// Selectors

/**
 * Whether an op is only passing through: on its first attempt, or behind one that
 * is. Every write is, for a moment, so counting them would flash the sync chip at
 * each tap.
 */
function isPassingThrough(op: SyncOp, { ops, sending }: SyncQueueState): boolean {
  const first = ops.find(isFor(op));
  return op.attempts === 0 && first?.attempts === 0 && sending.has(first.id);
}

/** The user's own changes waiting to sync, for the current user. */
export const selectPendingCount = (userId: string | null) => (s: SyncQueueState) => {
  if (!userId) return 0;
  return s.ops.filter((o) => o.userId === userId && isUserWrite(o) && !isPassingThrough(o, s))
    .length;
};

/** Every change not yet on the server for a user: queued plus set aside. */
export function unsyncedCount(userId: string | null): number {
  if (!userId) return 0;
  const { ops, retired } = useSyncQueue.getState();
  return [...ops, ...retired].filter((o) => o.userId === userId && isUserWrite(o)).length;
}

/**
 * Ops ready to attempt right now: due (nextAttemptAt <= now) and first in line
 * for their record.
 *
 * Two ops for one record can coexist — an edit queued while the earlier op was
 * on the wire, or an edit made before the create landed. The later one must wait
 * for the earlier to land: if the earlier
 * op failed into backoff and the later one ran first, the retry would then
 * overwrite the newer edit with the older payload, or re-create a row the later
 * op deleted.
 */
export function readyOps(ops: SyncOp[], userId: string, now = Date.now()): SyncOp[] {
  const seen = new Set<string>();
  const ready: SyncOp[] = [];
  for (const o of ops) {
    if (o.userId !== userId) continue;
    const key = `${o.entity}:${o.recordId}`;
    const first = !seen.has(key);
    seen.add(key);
    if (first && o.nextAttemptAt <= now) ready.push(o);
  }
  return ready;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUUID(id: string): boolean {
  return UUID_RE.test(id);
}
