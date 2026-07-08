import { mergeByUpdatedAt } from './lww';

interface R {
  id: string;
  updatedAt?: string | null;
  name?: string;
}

describe('mergeByUpdatedAt', () => {
  it('keeps remote when there is no overlap', () => {
    const remote: R[] = [{ id: 'a', updatedAt: '2026-01-01' }];
    const local: R[] = [];
    const merged = mergeByUpdatedAt(local, remote);
    expect(merged).toEqual(remote);
  });

  it('preserves a local-only record (pending create)', () => {
    const local: R[] = [{ id: 'local_1', updatedAt: '2026-01-01' }];
    const remote: R[] = [{ id: 'server_1', updatedAt: '2026-01-01' }];
    const merged = mergeByUpdatedAt(local, remote);
    expect(merged.map((r) => r.id).sort()).toEqual(['local_1', 'server_1']);
  });

  it('local wins when its updatedAt is newer', () => {
    const local: R[] = [{ id: 'a', updatedAt: '2026-02-01', name: 'local' }];
    const remote: R[] = [{ id: 'a', updatedAt: '2026-01-01', name: 'remote' }];
    const merged = mergeByUpdatedAt(local, remote);
    expect(merged).toEqual([{ id: 'a', updatedAt: '2026-02-01', name: 'local' }]);
  });

  it('remote wins when its updatedAt is newer', () => {
    const local: R[] = [{ id: 'a', updatedAt: '2026-01-01', name: 'local' }];
    const remote: R[] = [{ id: 'a', updatedAt: '2026-02-01', name: 'remote' }];
    const merged = mergeByUpdatedAt(local, remote);
    expect(merged).toEqual([{ id: 'a', updatedAt: '2026-02-01', name: 'remote' }]);
  });

  it('treats missing local updatedAt as older than any remote timestamp', () => {
    const local: R[] = [{ id: 'a', name: 'local' }];
    const remote: R[] = [{ id: 'a', updatedAt: '2020-01-01', name: 'remote' }];
    const merged = mergeByUpdatedAt(local, remote);
    expect(merged[0]!.name).toBe('remote');
  });

  it('treats missing remote updatedAt as older than any local timestamp', () => {
    const local: R[] = [{ id: 'a', updatedAt: '2020-01-01', name: 'local' }];
    const remote: R[] = [{ id: 'a', name: 'remote' }];
    const merged = mergeByUpdatedAt(local, remote);
    expect(merged[0]!.name).toBe('local');
  });

  it('is stable across large mixed inputs', () => {
    const remote: R[] = [
      { id: 'a', updatedAt: '2026-02-01', name: 'r-a' },
      { id: 'b', updatedAt: '2026-01-01', name: 'r-b' },
      { id: 'c', updatedAt: '2026-03-01', name: 'r-c' },
    ];
    const local: R[] = [
      { id: 'a', updatedAt: '2026-01-15', name: 'l-a' }, // older → remote wins
      { id: 'b', updatedAt: '2026-02-15', name: 'l-b' }, // newer → local wins
      { id: 'd', updatedAt: '2026-01-01', name: 'l-d' }, // local-only
    ];
    const merged = mergeByUpdatedAt(local, remote);
    const byId = Object.fromEntries(merged.map((r) => [r.id, r.name]));
    expect(byId).toEqual({ a: 'r-a', b: 'l-b', c: 'r-c', d: 'l-d' });
  });
});
