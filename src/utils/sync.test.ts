import { createId, isUuid } from './id';
import { rekeyLegacyIds, splitPending } from './sync';

const makeServer = (id: string) => ({ id, title: 'remote' });
const makeLocal = (id: string) => ({ id, title: 'local' });

describe('splitPending', () => {
  it('returns empty pending when all local items are on the server', () => {
    const remote = [makeServer('a'), makeServer('b')];
    const local = [makeLocal('a'), makeLocal('b')];
    const { pending, merged } = splitPending(remote, local);

    expect(pending).toEqual([]);
    expect(merged).toHaveLength(2);
  });

  it('extracts local-only items as pending (by remote presence, not id format)', () => {
    const remote = [makeServer('a')];
    const clientId = createId();
    const local = [makeLocal('a'), makeLocal(clientId)];
    const { pending, merged } = splitPending(remote, local);

    // clientId is a UUID not in remote → identified as pending
    expect(pending).toHaveLength(1);
    expect(pending[0]!.id).toBe(clientId);
    // merged = [...pending, ...remote]
    expect(merged).toHaveLength(2);
  });

  it('includes pending items at the front of the merged array', () => {
    const remote = [makeServer('b')];
    const clientId = createId();
    const local = [makeLocal(clientId), makeLocal('b')];
    const { merged } = splitPending(remote, local);

    // pending (clientId, not in remote) comes first
    expect(merged[0]!.id).toBe(clientId);
    expect(merged).toHaveLength(2);
  });

  it('returns empty arrays for empty inputs', () => {
    const { pending, merged } = splitPending([], []);
    expect(pending).toEqual([]);
    expect(merged).toEqual([]);
  });

  it('ignores remote-only items (they come through merged)', () => {
    const remote = [makeServer('a'), makeServer('b')];
    const local: { id: string; title: string }[] = [];
    const { pending, merged } = splitPending(remote, local);

    expect(pending).toEqual([]);
    expect(merged).toEqual([...remote]);
  });
});

describe('rekeyLegacyIds', () => {
  it('replaces pre-UUID-migration ids with real uuids', () => {
    const { records, idMap } = rekeyLegacyIds([{ id: 'habit_lx3k9a2b' }]);
    expect(idMap.size).toBe(1);
    expect(isUuid(records[0]!.id)).toBe(true);
    expect(idMap.get('habit_lx3k9a2b')).toBe(records[0]!.id);
  });

  it('leaves records that already have uuids untouched', () => {
    const input = [{ id: createId() }, { id: createId() }];
    const { records, idMap } = rekeyLegacyIds(input);
    expect(idMap.size).toBe(0);
    // Same array reference — nothing to do, so nothing is copied.
    expect(records).toBe(input);
  });

  it('preserves the rest of the record', () => {
    const { records } = rekeyLegacyIds([{ id: 'rtn_abc', name: 'Wind-down', steps: [1, 2] }]);
    expect(records[0]!.name).toBe('Wind-down');
    expect(records[0]!.steps).toEqual([1, 2]);
  });

  it('gives each legacy record a distinct id', () => {
    const { records } = rekeyLegacyIds([{ id: 'a_1' }, { id: 'b_2' }, { id: 'c_3' }]);
    expect(new Set(records.map((r) => r.id)).size).toBe(3);
  });
});
