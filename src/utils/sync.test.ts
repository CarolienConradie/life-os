import { createId } from './id';
import { splitPending } from './sync';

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

  it('extracts local-only items as pending', () => {
    const remote = [makeServer('a')];
    const clientId = createId();
    const local = [makeLocal('a'), makeLocal(clientId)];
    const { pending, merged } = splitPending(remote, local);

    expect(pending).toHaveLength(1);
    expect(pending[0]!.id).toBe(clientId);
    expect(merged).toContainEqual(pending[0]);
  });

  it('includes pending items at the front of the merged array', () => {
    const remote = [makeServer('b')];
    const clientId = createId();
    const local = [makeLocal(clientId), makeLocal('b')];
    const { merged } = splitPending(remote, local);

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
