# Offline-first sync

LifeOS is designed to work with intermittent or absent connectivity: the
morning ritual must happen even if you're on a plane, and edits made offline
must arrive on the server whenever it comes back. This doc describes the
contract that makes that possible.

## Guarantees

1. **Every mutation is durable.** As soon as a store mutation returns, the
   change is in memory _and_ in AsyncStorage. It survives a crash.
2. **No write is silently dropped.** If Supabase is unreachable at the moment
   of a mutation, the intended operation is queued for retry — for as long as
   the connection stays down. A write the _server_ refuses eight times is set
   aside rather than deleted, and the sync chip offers to try it again.
3. **The user can see when writes are outstanding.** The `SyncIndicator` chip
   in the Dashboard header shows the pending count and taps to flush.
4. **The later edit wins, whichever device it came from and whenever it
   arrives.** Both halves of the system agree on this now: load merges by
   `updated_at`, and a write carries the timestamp of the _edit_ and is refused
   if the server already holds something newer.

   They used to disagree. An update stamped `updated_at` with the clock at the
   moment it was _sent_, and applied unconditionally — so an edit made offline
   on Monday and flushed on Friday arrived claiming Friday and overwrote a real
   Thursday edit from another device. The older change won by syncing later,
   which is the opposite of this guarantee. See
   `services/conditionalUpdate.ts`.

   The database had the same bug one layer down until migration 0072: its
   `updated_at` trigger replaced the edit's time with the server's clock, so
   the comparison still used arrival time for whichever edit landed first. The
   trigger now keeps a time the write moves forward, and stamps the clock only
   on a write that sets none or would move the row back.

   When a write loses that comparison it is not retried and not an error: the
   server's row is the winner, and the next load adopts it for the same reason
   it was preferred.

## What we don't guarantee

- **Multi-user collaboration.** LWW is fine for one human on multiple
  devices; it will silently overwrite conflicting edits from a second author.
- **Field-level merging.** If both sides edit the same record, the winner's
  fields fully replace the loser's. A CRDT would be needed otherwise. The
  loser is **kept** rather than discarded — see "The conflict log" below.
- **Ordering across entities.** A task and a habit that were edited in the
  same second may sync in either order.

## The conflict log

The rule above used to be the whole story, and the losing side of it was
invisible. `updateIfNotStale` returned `applied: false` and the row that won;
all three callers destructured `const { row } = …` and dropped the flag, and the
stores dropped the return value. So:

1. phone, offline on Monday — edit a task's title
2. laptop, online on Thursday — edit the same title
3. phone reconnects on Friday and flushes

Step 3 is refused, which is guarantee 4 working as intended. But the phone went
on showing Monday's title until the next `load()`, where `mergeByUpdatedAt`
preferred the server's row and replaced it — so the edit vanished on an
unrelated refresh, with nothing recorded and nothing said.

`src/services/conflictLog.ts` keeps what was discarded: the losing patch, the row
that beat it, and both timestamps, under `@lifeos/sync-conflicts-v1` (newest 50).
`Profile → Overwritten edits` lists them field by field and offers to put one
back. Three things worth knowing about it:

- **Recording happens in `updateIfNotStale`**, not in each service — it is the
  one place that learns an edit was discarded. Its `conflict` argument is
  required for that reason: an optional one would let a new caller quietly go
  back to losing writes.
- **A restore is an ordinary write with a fresh timestamp.** Replaying the edit
  with its original timestamp would lose the same comparison all over again and
  the button would appear to do nothing. This does mean a restore can lose its
  own race against a device that is still editing.
- **The device that lost keeps a snapshot; every device gets the record.** The
  local log holds the winning row as it stood, because that device saw it in the
  refusal and needs it offline. Migration 0048 adds `sync_conflicts`, which the
  losing device publishes to and the others read: same owner-scoped RLS, closed
  to `anon`, realtime, and swept of resolved rows after 90 days.

  What the shared row deliberately does **not** carry is the winning snapshot.
  The winner is the live record, which any device can already read; a copy here
  would duplicate it and go stale the moment anything edits it again. So a
  reader renders a shared conflict as "the live record, against `losing_patch`",
  and `conflictFields` takes the live record for exactly that case.

  Publishing goes through the outbox like any other write — a conflict is
  detected the instant a flush gets an answer, which is when the connection is
  least reliable. If it never lands, the local record is still there; the shared
  copy is the broadcast, not the guarantee.

  A refused write is retried on the backoff schedule and loses again each time,
  so the row's natural key is `(user, entity, record, losing_edited_at)` — the
  key of the _event_ — and the publish is an upsert that ignores duplicates.

A conflict is only possible with Supabase configured and a real account signed
in. There are none in demo mode, because there is no server to race.

## The queue

The queue lives in `src/services/syncQueue.ts`. It's a Zustand store backed
by AsyncStorage under `@lifeos/sync-queue-v1`, holding a flat list of
`SyncOp` records:

```ts
interface SyncOp {
  id: string; // internally-generated op id
  entity: SyncEntity; // 'tasks' | 'habits' | 'dailyState' | 'ritualSkip' | …
  kind: SyncOpKind; // 'create' | 'update' | 'delete' | 'restore' | 'upsert'
  recordId: string; // the domain record id
  userId: string; // owner — cleared on sign-out
  payload: Record<string, unknown>;
  attempts: number; // incremented on each failure; drives the backoff
  failures?: number; // failures the server returned; a lost connection doesn't count
  createdAt: string;
  nextAttemptAt: number; // ms since epoch; op is ineligible until now
  lastError?: string;
}
```

### Enqueue dedupe rules

- **Consecutive updates on the same record collapse** into one op, merging
  their payloads (last writer per key wins).
- **An update following a queued create folds into the create** — no second
  op is written; the create's payload absorbs the update.
- **A delete cancels a still-queued create for the same record** — both ops
  are dropped, since the server never saw the create.
- **Nothing merges into, or cancels, the op being sent.** Its payload is
  already on the wire and the engine removes it by id when the server answers,
  so a later edit is queued behind it, and a delete follows an in-flight create.
- **One record, one op at a time.** When a record has two queued ops, only the
  older is eligible (`readyOps`). The newer one waits even if the older is in
  backoff — otherwise the retry would overwrite the newer edit.

Rules live in `useSyncQueue.enqueue` and `readyOps`; tests in
`syncQueue.test.ts` and `syncEngine.test.ts`.

### Batches

`append` is the queue's other way in, for an append-only entity whose items are
many and small. Today that is only `uiEvents`, the usage log
(`store/usageLog.ts`, migration 0071). Items join one `create` op as
`payload.items`, and the engine sends the op as one request:

- **A batch opens held.** Its `nextAttemptAt` is five minutes out, so the
  10-second tick passes it by while it collects. It goes when it holds 100
  items, when the app leaves the foreground (`release`), or with any forced
  flush: a tap on the chip, a return to the foreground, sign-out.
- **Nothing joins a batch on the wire, or one the server refused.** A refused
  batch may never land, and would take the new items with it. One that only lost
  its connection keeps collecting: each item carries its own id and the service
  skips those already on the server, so a resend after a lost response stores
  nothing twice.
- **A usage batch is not the user's write.** The sync chip and the sign-out count
  leave it out (`isUserWrite`). A held batch would otherwise keep the chip up
  all day.

## The engine

`src/services/syncEngine.ts` is the worker. Interface:

```ts
syncEngine.start(userId); // starts a 10-second flush tick
syncEngine.stop(); // clears the tick
syncEngine.flush(userId); // one-shot flush (used by SyncIndicator tap)
```

Each due op is dispatched via a per-entity handler map. Success `ack`s the
op; failure calls `fail(id, err, nextAttemptAt)` where the next attempt time
is computed from an exponential backoff schedule:

```
failure:    1st   2nd   3rd    4th     5th    6th+
next try:   5s    15s   60s    5m      15m    30m (capped)
```

A tap on the sync chip retries everything immediately, whatever the backoff.

### When an op stops being retried

- **A lost connection never counts.** `isConnectivityError` (in `pgErrors.ts`)
  recognises a failed `fetch` on every platform and a retryable auth error; those
  failures keep the backoff but add nothing to `failures`. Offline for a day,
  the write is still queued when the connection comes back.
- **Eight refusals set the op aside.** When the server itself rejects an op
  eight times (a schema mismatch, a deleted parent row, a malformed payload),
  it moves from `ops` to `retired`, persisted under `@lifeos/sync-retired-v1`
  (newest 50 kept). The change is still on the device; the sync chip counts it
  as unsynced, and tapping the chip puts it back in the queue with a fresh count.
- **An op nothing can run is dropped.** No handler for its entity and kind, or
  an entity that has been removed from the app.

Concurrent `flush(uid)` calls coalesce: the second caller receives the same
in-flight promise rather than starting a second worker.

Only the _first_ failure of a given op is forwarded to Sentry, so a
persistent failure doesn't spam the project every 10 seconds.

## Reconciliation on load

Each store's `load()` follows this pattern:

```ts
async load() {
  const cached = await cache.get<Domain[]>(StorageKeys.thing);
  if (cached) set({ items: cached, loaded: true });  // paint immediately

  if (!userId || !isSupabaseConfigured) return;

  try {
    const remote = await thingsService.list(userId);
    const merged = mergeByUpdatedAt(get().items, remote);
    set({ items: merged, loaded: true });
    persist(merged);
  } catch { set({ loaded: true }); }
}
```

`mergeByUpdatedAt` (in `src/utils/lww.ts`) preserves any local record whose
`updatedAt` is newer than the corresponding remote record.

Two variants handle the upsert-by-key slices, which have no id to join on
(their local copy carries a client id while the server's has a generated one):

- `mergeByNaturalKey(local, remote, keyOf)` — same LWW policy, joined on the
  natural key instead. `dailyState` uses it, keyed on `date + slot`.
- `mergeByDate(local, remote)` — the pre-0038 policy for `morning` /
  `reflection`, kept for any slice with no `updatedAt` to compare. Those two now
  carry one (migration 0038) and use `mergeByNaturalKey` instead, so a fresher
  local edit finally wins over a stale server copy.

Both overlay via `mergeRemoteRow` rather than replacing wholesale: a field the
server has no column for (the client-only morning/evening state on
`morning_entries` and `reflections`) cannot be erased by a round-trip. Records that only
exist locally are kept as pending creates; the sync engine will drain them
on its next tick.

## Auth lifecycle

- On `hydrateFromSession(session)` the auth store calls
  `syncEngine.start(session.user.id)` — before fetching the profile, so an
  offline start still loads the queue, starts the tick and listens for other
  devices.
- **Opening with no network.** Past the access token's hour, supabase-js cannot
  return a session offline (it retries the refresh for ~25 s, then reports a
  retryable error and keeps the stored session). If a real account's profile is
  cached, the app opens signed in and local-only after at most 3 s; the refreshed
  session takes over when supabase-js reports it. A session that is genuinely
  gone still leads to sign-in, and the demo is never reopened this way.
- **Writes before the queue loads** are merged behind the stored ops, never
  written over them; the first such write starts the load itself.
- **Signing out.** Settings first gives queued changes up to 3 s to sync, then
  confirms with the count still unsynced (queued plus set aside) — "Sign out
  and discard" when that count is not zero, because sign-out clears this
  device: `syncEngine.stop()`, `clearForUser(uid)`, the ledger and the cache.
  With no connection, supabase-js keeps the stored session when its sign-out
  request fails, so `authService.signOut` removes it locally; otherwise the
  next launch would sign the same account back in.

## What's covered

| Store      | Enqueues on failure | Merge on load     | Deletion ledger + re-push |
| ---------- | ------------------- | ----------------- | ------------------------- |
| tasks      | ✓                   | LWW               | ✓                         |
| habits     | ✓                   | LWW               | ✓                         |
| routines   | ✓                   | LWW               | ✓                         |
| mood       | ✓ (append-only)     | union by id       | ✓                         |
| dayContext | ✓                   | LWW               | ✓                         |
| morning    | ✓ (upsert)          | LWW (natural key) | — no deletes              |
| reflection | ✓ (upsert)          | LWW (natural key) | — no deletes              |
| dailyState | ✓ (upsert)          | LWW (natural key) | — no deletes              |
| ritualSkip | ✓ (upsert/delete)   | union on load     | — keyed by date + ritual  |

The ledger (`syncLedger.ts`) is what lets a load tell a record deleted on
another device from one whose create has not landed; the re-push
(`enqueueMissingCreates`) sends local records the server has never seen. Every
id-keyed store that can delete records uses both.

`ritualSkip` deletes are keyed by `(user, date, ritual)` rather than by row id —
the client may never have seen the server's id — so its queue op carries the key
in `recordId` and the handler reads it off the payload. That is why
`EntityHandlers.remove` takes a payload argument; every id-keyed handler ignores
it.

### Retired entities

`goals`, `values`, `cycle` and `wellness` used to appear in the table above, and
`shopping` / `medication` were client-only stores waiting for services. All six
features have been removed (see the README).

Their ids moved from `SyncEntity` into `RETIRED_ENTITIES` in `syncQueue.ts`
rather than simply vanishing. That set exists for one specific failure: a device
that was offline when a feature was removed still holds queued ops naming it,
and an op whose entity has no handler would be retried until the end of time.
Ops for a retired entity are dropped on hydrate instead.

## Testing

- `src/utils/lww.test.ts` — merge policy behaviours.
- `src/services/syncQueue.test.ts` — enqueue dedupe, ack/fail, per-user
  clear, selectors.
- `src/services/syncEngine.test.ts` — flush success/failure paths per op
  kind, coalescing, backoff scheduling, user-scoping.

Run with `npm test`.
