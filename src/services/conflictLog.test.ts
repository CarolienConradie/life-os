import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  conflictFields,
  openConflicts,
  restorePatch,
  type SyncConflict,
  useConflictLog,
} from './conflictLog';

const UID = 'user-1';
const OTHER = 'user-2';
const STORAGE_KEY = '@lifeos/sync-conflicts-v1';

const MONDAY = '2026-09-14T09:00:00.000Z';
const THURSDAY = '2026-09-17T09:00:00.000Z';

function aLostEdit(over: Partial<Omit<SyncConflict, 'id' | 'detectedAt'>> = {}) {
  return {
    entity: 'tasks' as const,
    recordId: 't1',
    userId: UID,
    losingPatch: { title: 'from Monday', updatedAt: MONDAY },
    losingEditedAt: MONDAY,
    winningRow: { id: 't1', title: 'from Thursday', updated_at: THURSDAY },
    winningUpdatedAt: THURSDAY,
    ...over,
  };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  // Loaded by default — that is the state the app spends its life in, and it
  // keeps `note` from kicking off a read in the tests that are not about
  // hydration. The ones that are set this back to false themselves.
  useConflictLog.setState({ conflicts: [], hydrated: true });
});

/** Put the store back where it is on a cold launch. */
function asColdStart() {
  useConflictLog.setState({ conflicts: [], hydrated: false });
}

describe('conflictLog', () => {
  it('survives a restart — a lost edit is still there on the next launch', async () => {
    // The app's order: load the history on launch, then record against it.
    asColdStart();
    await useConflictLog.getState().hydrate();
    useConflictLog.getState().note(aLostEdit());

    // What a cold start looks like: fresh in-memory state, same storage.
    useConflictLog.setState({ conflicts: [], hydrated: false });
    await useConflictLog.getState().hydrate();

    const conflicts = useConflictLog.getState().conflicts;
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.losingPatch).toMatchObject({ title: 'from Monday' });
  });

  it('persists a conflict recorded before the history had loaded', async () => {
    // The ordering that actually bites: a queued op flushes and loses its race
    // during startup, before `hydrate` has run. `persist` is a no-op until then,
    // so `note` has to kick the load off or this conflict only ever exists in
    // memory and is gone on the next launch.
    asColdStart();
    useConflictLog.getState().note(aLostEdit());
    expect(useConflictLog.getState().conflicts).toHaveLength(1);

    // Let the load `note` started settle, then restart.
    await useConflictLog.getState().hydrate();
    useConflictLog.setState({ conflicts: [], hydrated: false });
    await useConflictLog.getState().hydrate();

    expect(useConflictLog.getState().conflicts).toHaveLength(1);
  });

  it('reads storage once when two callers hydrate at the same time', async () => {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([{ ...aLostEdit(), id: 'stored', detectedAt: MONDAY }]),
    );
    asColdStart();

    // Two reads racing each other each merge against the state they started
    // with, so the loser's merge drops whatever the winner added. Overlapping
    // callers must therefore get *the same* read, which is the contract itself
    // — asserting it on a call count instead would also catch unrelated reads
    // that happen to land inside the window.
    const first = useConflictLog.getState().hydrate();
    const second = useConflictLog.getState().hydrate();
    expect(second).toBe(first);

    await Promise.all([first, second]);

    expect(useConflictLog.getState().conflicts).toHaveLength(1);
    // Once loaded, a later call is a no-op rather than a fourth read.
    expect(useConflictLog.getState().hydrate()).not.toBe(first);
    expect(useConflictLog.getState().hydrated).toBe(true);
  });

  it('keeps a conflict noted during startup, rather than losing it to the read in flight', async () => {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([{ ...aLostEdit(), id: 'stored', recordId: 't-old', detectedAt: MONDAY }]),
    );
    // A write that happens before hydrate resolves. Overwriting it with the
    // stored list is how the sync queue used to lose a session's worth of ops.
    asColdStart();
    useConflictLog.getState().note(aLostEdit({ recordId: 't-new' }));

    await useConflictLog.getState().hydrate();

    const ids = useConflictLog.getState().conflicts.map((c) => c.recordId);
    expect(ids).toContain('t-old');
    expect(ids).toContain('t-new');
  });

  it('drops a malformed entry without losing the rest of the history', async () => {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        { ...aLostEdit(), id: 'good-1', detectedAt: MONDAY },
        { id: 'bad', entity: 'tasks' }, // truncated write, downgrade, older schema
        { ...aLostEdit(), id: 'good-2', detectedAt: MONDAY },
      ]),
    );

    asColdStart();
    await useConflictLog.getState().hydrate();

    expect(useConflictLog.getState().conflicts.map((c) => c.id)).toEqual(['good-1', 'good-2']);
  });

  it('keeps a conflict another device published, which has no winning row', async () => {
    const { winningRow: _unseen, ...published } = aLostEdit();
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([{ ...published, id: 'theirs', shared: true, detectedAt: MONDAY }]),
    );

    asColdStart();
    await useConflictLog.getState().hydrate();

    expect(useConflictLog.getState().conflicts).toMatchObject([{ id: 'theirs', shared: true }]);
  });

  it('starts empty rather than throwing when storage holds something that is not JSON', async () => {
    await AsyncStorage.setItem(STORAGE_KEY, 'not json at all');
    asColdStart();
    await expect(useConflictLog.getState().hydrate()).resolves.toBeUndefined();
    expect(useConflictLog.getState().conflicts).toEqual([]);
  });

  it('keeps the newest 50 and forgets older ones', async () => {
    for (let i = 0; i < 60; i++) {
      useConflictLog
        .getState()
        .note(aLostEdit({ recordId: `t${i}`, losingEditedAt: `${MONDAY}#${i}` }));
    }
    const conflicts = useConflictLog.getState().conflicts;
    expect(conflicts).toHaveLength(50);
    expect(conflicts[0]!.recordId).toBe('t10');
    expect(conflicts.at(-1)!.recordId).toBe('t59');
  });

  it('hides a restored conflict from the open list but keeps it in the history', () => {
    const noted = useConflictLog.getState().note(aLostEdit())!;

    expect(openConflicts(useConflictLog.getState().conflicts, UID)).toHaveLength(1);
    useConflictLog.getState().markRestored(noted.id);

    expect(openConflicts(useConflictLog.getState().conflicts, UID)).toHaveLength(0);
    expect(useConflictLog.getState().conflicts).toHaveLength(1);
    expect(useConflictLog.getState().conflicts[0]!.restoredAt).toBeTruthy();
  });

  it('never shows one account the conflicts of another', () => {
    useConflictLog.getState().note(aLostEdit());
    useConflictLog.getState().note(aLostEdit({ userId: OTHER, recordId: 't2' }));

    expect(openConflicts(useConflictLog.getState().conflicts, UID)).toHaveLength(1);
    expect(openConflicts(useConflictLog.getState().conflicts, OTHER)).toHaveLength(1);
    expect(openConflicts(useConflictLog.getState().conflicts, null)).toHaveLength(0);
  });

  it('clears one account on sign-out and leaves the other alone', () => {
    useConflictLog.getState().note(aLostEdit());
    useConflictLog.getState().note(aLostEdit({ userId: OTHER, recordId: 't2' }));

    useConflictLog.getState().clearForUser(UID);

    expect(openConflicts(useConflictLog.getState().conflicts, UID)).toHaveLength(0);
    expect(openConflicts(useConflictLog.getState().conflicts, OTHER)).toHaveLength(1);
  });

  it('lists the newest conflict first', () => {
    useConflictLog.getState().note(aLostEdit({ recordId: 'older' }));
    useConflictLog.getState().note(aLostEdit({ recordId: 'newer', losingEditedAt: THURSDAY }));

    expect(openConflicts(useConflictLog.getState().conflicts, UID).map((c) => c.recordId)).toEqual([
      'newer',
      'older',
    ]);
  });
});

describe('conflictFields', () => {
  function withPatch(losingPatch: Record<string, unknown>, winningRow: Record<string, unknown>) {
    return { ...aLostEdit(), losingPatch, winningRow, id: 'c1', detectedAt: THURSDAY };
  }

  it('lists only what the two versions actually disagree about', () => {
    // The service sends every column it decided to send, not just the ones the
    // user touched. Listing all of them buries the one that matters.
    const fields = conflictFields(
      withPatch(
        { title: 'Call the vet', priority: 'high', category: 'home' },
        { title: 'Call the vet back', priority: 'high', category: 'home' },
      ),
    );

    expect(fields).toEqual([{ field: 'title', mine: 'Call the vet', theirs: 'Call the vet back' }]);
  });

  it('joins a camelCase patch to its snake_case column', () => {
    const fields = conflictFields(withPatch({ dueDate: '2026-10-02' }, { due_date: '2026-10-09' }));
    expect(fields).toEqual([{ field: 'dueDate', mine: '2026-10-02', theirs: '2026-10-09' }]);
  });

  it.each([
    ['an omitted field and an empty array', undefined, []],
    ['an omitted field and a null column', undefined, null],
    ['an empty array and a null column', [], null],
    ['an empty array on both sides', [], []],
    ['an empty string and null', '', null],
  ])('treats %s as the same "not set"', (_name, mine, theirs) => {
    // Found by running the two-device demo for real: the patch omitted
    // `recurrenceDays` and Postgres returned `[]`, so the card listed a
    // difference whose two sides both rendered as "—".
    expect(
      conflictFields(withPatch({ recurrenceDays: mine }, { recurrence_days: theirs })),
    ).toEqual([]);
  });

  it('still reports a list that gained an item', () => {
    expect(conflictFields(withPatch({ tags: ['vet'] }, { tags: [] }))).toEqual([
      { field: 'tags', mine: ['vet'], theirs: [] },
    ]);
  });

  it('does not report a difference between an unset field and a null column', () => {
    // A patch that clears a field and a server row that never had one are the
    // same state, and showing it as a disagreement makes the list untrustworthy.
    expect(conflictFields(withPatch({ description: undefined }, { description: null }))).toEqual(
      [],
    );
  });

  it('compares lists by value, not by identity', () => {
    expect(conflictFields(withPatch({ tags: ['a', 'b'] }, { tags: ['a', 'b'] }))).toEqual([]);
    expect(conflictFields(withPatch({ tags: ['a'] }, { tags: ['a', 'b'] }))).toHaveLength(1);
  });

  it('never lists the timestamp or the id', () => {
    const fields = conflictFields(
      withPatch(
        { id: 't1', updatedAt: MONDAY, title: 'mine' },
        { id: 't1', updated_at: THURSDAY, title: 'theirs' },
      ),
    );
    expect(fields.map((f) => f.field)).toEqual(['title']);
  });
});

describe('restorePatch', () => {
  it('re-stamps the edit to now, or the restore would lose the same race again', () => {
    const conflict: SyncConflict = {
      ...aLostEdit(),
      id: 'c1',
      detectedAt: THURSDAY,
    };

    const patch = restorePatch(conflict);

    expect(patch.title).toBe('from Monday');
    // The old timestamp is what lost. Carrying it over would mean the restore is
    // refused by `updateIfNotStale` for exactly the original reason, and the
    // button would appear to do nothing.
    expect(patch.updatedAt).not.toBe(MONDAY);
    expect(String(patch.updatedAt) > THURSDAY).toBe(true);
  });
});
