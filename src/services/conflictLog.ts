import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';
import { create } from 'zustand';

import { createId } from '@/utils/id';

import { conflictsService, type SharedConflict } from './conflictsService';
import type { SyncEntity } from './syncQueue';

/**
 * What last-write-wins threw away, kept so the user can get it back.
 *
 * The gap this closes
 *
 * `conditionalUpdate.updateIfNotStale` already knows when an edit loses a race:
 * it returns `applied: false` and the row the server kept. Nothing read it.
 * Every caller destructured `const { row } = ...` and dropped the flag, and the
 * stores dropped the return value entirely — so the sequence below lost a real
 * edit at three layers without a word:
 *
 *   1. phone, offline on Monday: edit a task's title
 *   2. laptop, online on Thursday: edit the same task's title
 *   3. phone reconnects on Friday and flushes
 *
 * Step 3 is refused, correctly — Thursday is newer than Monday, and that is the
 * guarantee docs/sync.md makes. But the phone kept showing Monday's title until
 * the next `load()`, when `mergeByUpdatedAt` preferred the server's row and
 * replaced it. The user's edit then vanished at an unrelated moment — a
 * refresh, a foreground, a relaunch — with no explanation and no record.
 *
 * docs/sync.md's "What we don't guarantee" has always admitted this ("the
 * winner's fields fully replace the loser's"). The app never said it out loud.
 * This log is where it does.
 *
 * What this is not
 *
 * Not a merge, and not a CRDT. LWW still decides; this records the decision and
 * the discarded side so a human can overrule it. Restoring is itself an
 * ordinary write with a fresh timestamp — see `restorePatch` — which means a
 * restore can lose its own race if the other device is still editing. That is
 * the honest behaviour for this policy rather than a gap in it.
 *
 * Local to the device that lost, like `syncLedger`: no migration, no table, and
 * nothing extra reaching the server. The trade-off is that the laptop never
 * learns the phone's edit existed, which is fine — the phone is where the
 * recovery has to happen, because the phone is where the text was typed.
 */

export interface SyncConflict {
  id: string;
  entity: SyncEntity;
  /** The record both sides were editing. */
  recordId: string;
  /** The account that lost the race. Cleared with the rest on sign-out. */
  userId: string;
  /**
   * The edit that lost — the column/value pairs actually sent, so the list can
   * show what would have changed rather than a whole row the user never saw.
   */
  losingPatch: Record<string, unknown>;
  /** When the losing edit was *made*. Not when it was sent. */
  losingEditedAt: string;
  /**
   * The row the server kept, as it stood when the race was lost.
   *
   * Only on a conflict *this* device recorded — it saw the winning row in the
   * refusal. A conflict published by another device deliberately carries none:
   * the winner is the live record, which this device can read for itself, and a
   * snapshot would go stale the moment anything edits it again. See
   * conflictsService.
   */
  winningRow?: Record<string, unknown>;
  /** True when this arrived from another device rather than being seen here. */
  shared?: boolean;
  /** The winner's `updated_at` — what the comparison turned on. */
  winningUpdatedAt: string;
  detectedAt: string;
  /** Set once the user has put the losing version back. Kept, not deleted, so
   *  the history stays readable: "you restored this" is also information. */
  restoredAt?: string;
}

const STORAGE_KEY = '@lifeos/sync-conflicts-v1';

/**
 * Oldest conflicts are dropped past this. Same reasoning and same number as
 * `syncQueue`'s retired list: a conflict nobody restored in fifty edits is not
 * one they are coming back for, and an unbounded list in AsyncStorage is a slow
 * leak on a device that syncs for years.
 */
const MAX_CONFLICTS = 50;

/**
 * What a stored conflict has to look like to be worth showing.
 *
 * Same reasoning as `syncQueue`'s `storedOpSchema`: this arrives from
 * AsyncStorage, which is only as trustworthy as the last write to it. Parsing
 * per entry means one bad record costs that record, not the whole history.
 */
const storedConflictSchema = z.object({
  id: z.string().min(1),
  entity: z.string().min(1),
  recordId: z.string().min(1),
  userId: z.string().min(1),
  losingPatch: z.record(z.unknown()),
  losingEditedAt: z.string().min(1),
  // Absent on a conflict another device published. Required here, it threw those
  // away at every launch until the server sent them again.
  winningRow: z.record(z.unknown()).optional(),
  shared: z.boolean().optional(),
  winningUpdatedAt: z.string().min(1),
  detectedAt: z.string().min(1),
  restoredAt: z.string().min(1).optional(),
});

function parseStored(raw: string | null): SyncConflict[] {
  if (!raw) return [];
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const out: SyncConflict[] = [];
  for (const entry of list) {
    const parsed = storedConflictSchema.safeParse(entry);
    if (parsed.success) out.push(parsed.data as SyncConflict);
  }
  return out;
}

interface ConflictLogState {
  conflicts: SyncConflict[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  /** Record a lost race. Returns the stored conflict, for tests and telemetry. */
  note: (conflict: Omit<SyncConflict, 'id' | 'detectedAt' | 'restoredAt'>) => SyncConflict | null;
  /**
   * Pull the conflicts other devices published, and merge them in.
   *
   * Local wins on id: this device's own record of a race it lost carries the
   * winning row it actually saw, and the shared row deliberately does not — see
   * conflictsService. A remote row for a race *another* device lost is new
   * information and is added.
   */
  loadShared: (userId: string) => Promise<void>;
  markRestored: (id: string) => void;
  dismiss: (id: string) => void;
  clearForUser: (userId: string) => void;
}

/**
 * Until the stored history has loaded, writing would replace it with only what
 * this session has recorded — silently dropping every conflict from before the
 * launch. `hydrate` merges the two and writes once it lands. Same guard, and the
 * same reason, as `syncQueue.persist`.
 */
function persist(conflicts: SyncConflict[]) {
  if (!useConflictLog.getState().hydrated) return;
  void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(conflicts)).catch(() => {});
}

/** Keeps overlapping `hydrate` calls to a single read, as `syncQueue` does. */
let hydrating: Promise<void> | null = null;

/**
 * How a recorded conflict reaches the other device.
 *
 * Injected rather than imported so this module keeps no dependency on the sync
 * queue — `conditionalUpdate` already reaches in here, and a cycle between the
 * two would be a real one. `setConflictPublisher` is called once at startup.
 */
let publish: (conflict: SyncConflict) => void = () => {};

export function setConflictPublisher(fn: (conflict: SyncConflict) => void) {
  publish = fn;
}

function publishConflict(conflict: SyncConflict) {
  try {
    publish(conflict);
  } catch (err) {
    // Publishing is the nicety; the local record is the guarantee.
    if (__DEV__) console.warn('[conflictLog] could not publish a conflict', err);
  }
}

export const useConflictLog = create<ConflictLogState>((set, get) => ({
  conflicts: [],
  hydrated: false,

  hydrate() {
    if (get().hydrated) return Promise.resolve();
    // Two reads racing each other both merge against the state they started
    // with, so the loser's merge drops whatever the winner added. One read.
    if (hydrating) return hydrating;
    hydrating = (async () => {
      const raw = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
      const stored = parseStored(raw);
      // Anything noted before the load wins over the stored copy for the same
      // id, and otherwise both are kept: a conflict detected during startup
      // must not be erased by the read that was already in flight.
      const byId = new Map(stored.map((c) => [c.id, c]));
      for (const c of get().conflicts) byId.set(c.id, c);
      const conflicts = [...byId.values()].slice(-MAX_CONFLICTS);
      set({ conflicts, hydrated: true });
      persist(conflicts);
    })().finally(() => {
      hydrating = null;
    });
    return hydrating;
  },

  note(conflict) {
    // A write the server refused because its own copy was newer, where *the
    // same* edit is already recorded, is the retry of one race rather than a
    // second one. Dedupe on (record, edit time) so a queued op retried through
    // its backoff does not fill the list with copies of itself.
    const duplicate = get().conflicts.find(
      (c) =>
        c.recordId === conflict.recordId &&
        c.entity === conflict.entity &&
        c.losingEditedAt === conflict.losingEditedAt,
    );
    if (duplicate) return duplicate;

    const stored: SyncConflict = {
      ...conflict,
      id: createId(),
      detectedAt: new Date().toISOString(),
    };
    const conflicts = [...get().conflicts, stored].slice(-MAX_CONFLICTS);
    set({ conflicts });
    // `persist` is a no-op before the stored history has loaded, so start that
    // load here rather than leaving this conflict in memory until something else
    // happens to trigger one. Same shape as the sync queue, where the first
    // write before hydration is what kicks the read off.
    if (!get().hydrated) void get().hydrate();
    else persist(conflicts);

    // Publish it, so the device that *won* can offer this version back too.
    // Through the outbox rather than a direct call: a conflict is detected the
    // moment a flush gets an answer, which is exactly when the connection is
    // least reliable, and the local copy above is already safe either way.
    // See conflictsService and migration 0048.
    publishConflict(stored);
    return stored;
  },

  async loadShared(userId) {
    await get().hydrate();
    let remote: SharedConflict[];
    try {
      remote = await conflictsService.list(userId);
    } catch {
      // Offline, or the table is not there yet on an older project. The local
      // half is the one that matters; this is the broadcast.
      return;
    }
    const byId = new Map<string, SyncConflict>();
    for (const r of remote) byId.set(r.id, r as unknown as SyncConflict);
    for (const local of get().conflicts) {
      const shared = byId.get(local.id);
      // Local wins on the body: a conflict this device recorded knows the row
      // that beat it, and the shared copy of the same event does not.
      //
      // Resolution is the exception, and it has to be, or settling one on the
      // other device leaves this one still offering a version that is already
      // back in place. A decision made anywhere settles it everywhere, and the
      // earlier of the two timestamps is the one that actually happened.
      const restoredAt =
        local.restoredAt && shared?.restoredAt
          ? local.restoredAt < shared.restoredAt
            ? local.restoredAt
            : shared.restoredAt
          : (local.restoredAt ?? shared?.restoredAt);
      byId.set(local.id, { ...local, ...(restoredAt ? { restoredAt } : {}) });
    }
    const conflicts = [...byId.values()].slice(-MAX_CONFLICTS);
    set({ conflicts });
    persist(conflicts);
    void conflictsService.prune().catch(() => {});
  },

  markRestored(id) {
    const now = new Date().toISOString();
    const conflicts = get().conflicts.map((c) => (c.id === id ? { ...c, restoredAt: now } : c));
    set({ conflicts });
    persist(conflicts);
    // So the other device stops offering a version this one has just put back.
    // Best-effort: the local list is already right, and a missed update leaves
    // a settled conflict showing elsewhere rather than losing anything.
    void conflictsService.resolve(id).catch(() => {});
  },

  dismiss(id) {
    const conflicts = get().conflicts.filter((c) => c.id !== id);
    set({ conflicts });
    persist(conflicts);
    // Dismissing is a decision too — the other device should not keep asking.
    void conflictsService.resolve(id).catch(() => {});
  },

  clearForUser(userId) {
    const conflicts = get().conflicts.filter((c) => c.userId !== userId);
    set({ conflicts });
    persist(conflicts);
  },
}));

/** Conflicts for this user that have not been restored, newest first. */
export function openConflicts(conflicts: SyncConflict[], userId: string | null): SyncConflict[] {
  if (!userId) return [];
  return conflicts.filter((c) => c.userId === userId && !c.restoredAt).reverse();
}

/**
 * The patch that puts the losing version back.
 *
 * Stamped **now**, not with the original edit time: the whole reason the edit
 * lost is that its timestamp was older than the server's, so replaying it
 * unchanged would lose the same comparison again and the restore would appear
 * to do nothing. Re-stamping is what makes the user's "I meant this one" the
 * latest write — which is the same rule the rest of the system runs on, applied
 * to a decision a human just made.
 */
export function restorePatch(conflict: SyncConflict): Record<string, unknown> {
  const { updatedAt: _ignored, ...fields } = conflict.losingPatch;
  return { ...fields, updatedAt: new Date().toISOString() };
}

/** One field the two versions disagree about. */
export interface ConflictField {
  /** The domain field name, e.g. `dueDate`. */
  field: string;
  /** What this device tried to write. */
  mine: unknown;
  /** What the server kept. */
  theirs: unknown;
}

function snakeOf(camel: string): string {
  return camel.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

/**
 * "Not set", in every spelling the two sides use for it.
 *
 * A patch omits a field it did not touch (`undefined`); Postgres returns an
 * empty array for a `not null default '{}'` column and `null` for a nullable
 * one. All three mean the same thing to a reader, and all three render as "—".
 */
function isBlank(v: unknown): boolean {
  if (v === null || v === undefined || v === '') return true;
  return Array.isArray(v) && v.length === 0;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  // Both empty, differently spelled. Without this the first run of the real
  // two-device demo listed "Recurrence days — Yours: — · Kept: —" as a
  // disagreement, because the patch omitted the field and the server returned
  // `[]`. A row where both sides read "—" makes the whole list less believable.
  if (isBlank(a) && isBlank(b)) return true;
  // Arrays and plain objects (tags, recurrenceDays, overrides) are compared by
  // value: two equal tag lists are not a disagreement to show the user.
  if (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

/**
 * Not a disagreement anyone can act on. `updatedAt` is the thing being compared
 * and `id` is what makes them the same record; the rest is about the save rather
 * than what was written. A day's entry is saved whole, so its patch has these.
 * They stay in the patch, because a restore puts them back.
 */
const NOT_SHOWN = new Set([
  'id',
  'userId',
  'createdAt',
  'updatedAt',
  'recordedAt',
  'timezone',
  'source',
  'durationMs',
]);

/**
 * What actually differed between the edit that lost and the row that won.
 *
 * The patch is in domain shape and the row is a database row, so the join is
 * camel-to-snake. That conversion is confined to this function, which is for
 * *display* only — nothing writes through it. A restore replays
 * `conflict.losingPatch` as it stands, which is already the shape
 * `store.update` takes.
 *
 * Fields whose values match are dropped. A patch carries every column the
 * service decided to send, not only the ones the user touched, so without this
 * a one-word title change would list a dozen identical rows and bury the
 * difference that matters.
 */
export function conflictFields(
  conflict: SyncConflict,
  /**
   * The record as it stands now, in domain shape — used when the conflict has
   * no `winningRow` of its own, which is every conflict another device
   * published. The winner is simply the live record, and reading it here is
   * why the shared row does not carry a snapshot that would go stale.
   */
  liveRecord?: Record<string, unknown>,
): ConflictField[] {
  const out: ConflictField[] = [];
  const winner = conflict.winningRow;
  for (const [field, mine] of Object.entries(conflict.losingPatch)) {
    if (NOT_SHOWN.has(field)) continue;
    // The snapshot is snake_case (a database row); the live record is already
    // in domain shape, so it needs no conversion.
    const theirs = winner ? winner[snakeOf(field)] : liveRecord?.[field];
    if (sameValue(mine, theirs)) continue;
    out.push({ field, mine, theirs });
  }
  return out;
}
