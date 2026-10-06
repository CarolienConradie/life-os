const UID = 'user-1';
jest.mock('@/store/currentUser', () => ({ currentUserId: () => UID }));

const mockList = jest.fn();
const mockPublish = jest.fn(async (_conflict: unknown) => {});
const mockResolve = jest.fn(async (_id: string) => {});
const mockPrune = jest.fn(async () => {});
jest.mock('./conflictsService', () => ({
  conflictsService: {
    list: (userId: string) => mockList(userId),
    publish: (conflict: unknown) => mockPublish(conflict),
    resolve: (id: string) => mockResolve(id),
    prune: () => mockPrune(),
  },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  conflictFields,
  setConflictPublisher,
  type SyncConflict,
  useConflictLog,
} from './conflictLog';

const MONDAY = '2026-09-14T09:00:00.000Z';
const THURSDAY = '2026-09-17T09:00:00.000Z';

/** A conflict this device recorded: it saw the row that beat it. */
function localConflict(over: Partial<SyncConflict> = {}): SyncConflict {
  return {
    id: 'local-1',
    entity: 'tasks',
    recordId: 't1',
    userId: UID,
    losingPatch: { title: 'from this device', updatedAt: MONDAY },
    losingEditedAt: MONDAY,
    winningRow: { id: 't1', title: 'from the laptop', updated_at: THURSDAY },
    winningUpdatedAt: THURSDAY,
    detectedAt: THURSDAY,
    ...over,
  };
}

/** A conflict another device published: deliberately no winning row. */
function sharedConflict(over: Partial<SyncConflict> = {}): SyncConflict {
  return {
    id: 'remote-1',
    entity: 'tasks',
    recordId: 't2',
    userId: UID,
    losingPatch: { title: 'from the phone', updatedAt: MONDAY },
    losingEditedAt: MONDAY,
    winningUpdatedAt: THURSDAY,
    detectedAt: THURSDAY,
    shared: true,
    ...over,
  };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  [mockList, mockPublish, mockResolve, mockPrune].forEach((m) => m.mockClear());
  mockList.mockResolvedValue([]);
  useConflictLog.setState({ conflicts: [], hydrated: true });
  setConflictPublisher(() => {});
});

describe('loadShared', () => {
  it('brings in a conflict another device lost', () => {
    mockList.mockResolvedValue([sharedConflict()]);
    return useConflictLog
      .getState()
      .loadShared(UID)
      .then(() => {
        const ids = useConflictLog.getState().conflicts.map((c) => c.id);
        expect(ids).toContain('remote-1');
      });
  });

  it('keeps this device’s own copy of a race it lost', async () => {
    // The local record carries the row that beat it; the shared copy of the
    // same event deliberately does not. Letting the server version win would
    // throw away the only snapshot of what this device actually saw.
    useConflictLog.setState({ conflicts: [localConflict()], hydrated: true });
    mockList.mockResolvedValue([{ ...localConflict(), winningRow: undefined, shared: true }]);

    await useConflictLog.getState().loadShared(UID);

    const kept = useConflictLog.getState().conflicts.find((c) => c.id === 'local-1');
    expect(kept?.winningRow).toEqual({ id: 't1', title: 'from the laptop', updated_at: THURSDAY });
  });

  it('leaves the local half alone when the server cannot be reached', async () => {
    useConflictLog.setState({ conflicts: [localConflict()], hydrated: true });
    mockList.mockRejectedValue(new Error('offline'));

    await expect(useConflictLog.getState().loadShared(UID)).resolves.toBeUndefined();

    expect(useConflictLog.getState().conflicts).toHaveLength(1);
  });

  it('sweeps resolved rows while it is there', async () => {
    await useConflictLog.getState().loadShared(UID);
    expect(mockPrune).toHaveBeenCalled();
  });
});

describe('publishing', () => {
  it('hands a newly recorded conflict to the publisher', () => {
    const published: SyncConflict[] = [];
    setConflictPublisher((c) => published.push(c));

    useConflictLog.getState().note({
      entity: 'tasks',
      recordId: 't9',
      userId: UID,
      losingPatch: { title: 'mine' },
      losingEditedAt: MONDAY,
      winningRow: { title: 'theirs' },
      winningUpdatedAt: THURSDAY,
    });

    expect(published).toHaveLength(1);
    expect(published[0]!.recordId).toBe('t9');
  });

  it('records the conflict even when publishing throws', () => {
    // The local record is the guarantee; reaching the other device is a nicety.
    setConflictPublisher(() => {
      throw new Error('queue is wedged');
    });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const noted = useConflictLog.getState().note({
      entity: 'tasks',
      recordId: 't9',
      userId: UID,
      losingPatch: { title: 'mine' },
      losingEditedAt: MONDAY,
      winningRow: { title: 'theirs' },
      winningUpdatedAt: THURSDAY,
    });

    expect(noted).not.toBeNull();
    expect(useConflictLog.getState().conflicts).toHaveLength(1);
    warn.mockRestore();
  });

  it('tells the other device when one is settled', () => {
    useConflictLog.setState({ conflicts: [localConflict()], hydrated: true });

    useConflictLog.getState().markRestored('local-1');
    expect(mockResolve).toHaveBeenCalledWith('local-1');

    useConflictLog.getState().dismiss('local-1');
    expect(mockResolve).toHaveBeenCalledTimes(2);
  });
});

describe('conflictFields without a snapshot', () => {
  it('compares a shared conflict against the record as it stands now', () => {
    // The winner is the live record — which is why the shared row does not
    // carry a snapshot that would go stale the moment anything edits it.
    const fields = conflictFields(sharedConflict({ losingPatch: { title: 'from the phone' } }), {
      title: 'what is there now',
    });
    expect(fields).toEqual([
      { field: 'title', mine: 'from the phone', theirs: 'what is there now' },
    ]);
  });

  it('reads the live record in domain shape, not snake_case', () => {
    const fields = conflictFields(sharedConflict({ losingPatch: { dueDate: '2026-10-02' } }), {
      dueDate: '2026-10-09',
    });
    expect(fields).toEqual([{ field: 'dueDate', mine: '2026-10-02', theirs: '2026-10-09' }]);
  });

  it('shows the losing version alone when the record has since been deleted', () => {
    const fields = conflictFields(sharedConflict({ losingPatch: { title: 'from the phone' } }));
    expect(fields).toEqual([{ field: 'title', mine: 'from the phone', theirs: undefined }]);
  });

  it('still prefers its own snapshot when it has one', () => {
    const fields = conflictFields(localConflict(), { title: 'ignored' });
    expect(fields).toEqual([
      { field: 'title', mine: 'from this device', theirs: 'from the laptop' },
    ]);
  });
});

describe('resolution travels back to the device that recorded it', () => {
  // Settling a conflict on the *other* device must settle it here too, or this
  // one keeps offering a version that is already back in place. Found by
  // running the two-device demo: A kept showing "Overwritten edits (1)" after
  // B had restored it.
  it('adopts a resolution the other device made', async () => {
    useConflictLog.setState({ conflicts: [localConflict()], hydrated: true });
    mockList.mockResolvedValue([
      { ...localConflict(), winningRow: undefined, shared: true, restoredAt: THURSDAY },
    ]);

    await useConflictLog.getState().loadShared(UID);

    const merged = useConflictLog.getState().conflicts.find((c) => c.id === 'local-1');
    expect(merged?.restoredAt).toBe(THURSDAY);
    // And the body is still this device's, which is the half local wins.
    expect(merged?.winningRow).toBeDefined();
  });

  it('keeps the earlier decision when both sides settled it', async () => {
    const earlier = '2026-09-15T09:00:00.000Z';
    useConflictLog.setState({
      conflicts: [localConflict({ restoredAt: THURSDAY })],
      hydrated: true,
    });
    mockList.mockResolvedValue([
      { ...localConflict(), winningRow: undefined, shared: true, restoredAt: earlier },
    ]);

    await useConflictLog.getState().loadShared(UID);

    expect(useConflictLog.getState().conflicts[0]!.restoredAt).toBe(earlier);
  });

  it('leaves an unsettled conflict unsettled', async () => {
    useConflictLog.setState({ conflicts: [localConflict()], hydrated: true });
    mockList.mockResolvedValue([{ ...localConflict(), winningRow: undefined, shared: true }]);

    await useConflictLog.getState().loadShared(UID);

    expect(useConflictLog.getState().conflicts[0]!.restoredAt).toBeUndefined();
  });
});
