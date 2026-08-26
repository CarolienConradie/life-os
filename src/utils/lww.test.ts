import { mergeByDate, mergeByUpdatedAt, mergeRemoteRow } from './lww';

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

describe('mergeByDate', () => {
  const local = (date: string, tag: string) => ({ date, tag });

  it('keeps a local-only day that the server has not seen yet', () => {
    // The H2 bug: an offline reflection vanished because load() replaced the
    // whole list with the remote one before the queued write had drained.
    const merged = mergeByDate([local('2026-03-02', 'offline')], [local('2026-03-01', 'server')]);
    expect(merged.map((e) => e.tag).sort()).toEqual(['offline', 'server']);
  });

  it('prefers the server copy when both sides have the same day', () => {
    const merged = mergeByDate([local('2026-03-01', 'stale')], [local('2026-03-01', 'canonical')]);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.tag).toBe('canonical');
  });

  it('returns newest day first', () => {
    const merged = mergeByDate(
      [local('2026-03-01', 'a')],
      [local('2026-03-03', 'c'), local('2026-03-02', 'b')],
    );
    expect(merged.map((e) => e.date)).toEqual(['2026-03-03', '2026-03-02', '2026-03-01']);
  });

  it('keeps local fields the server has no column for', () => {
    // morning_entries / reflections carry client-only state (mood, energy…).
    // Their mappers omit those keys, so a whole-row replacement erased them.
    const merged = mergeByDate(
      [{ date: '2026-03-01', tag: 'stale', mood: 4 }],
      [{ date: '2026-03-01', tag: 'canonical' } as { date: string; tag: string; mood?: number }],
    );
    expect(merged[0]).toEqual({ date: '2026-03-01', tag: 'canonical', mood: 4 });
  });
});

describe('mergeRemoteRow', () => {
  it('lets the remote value win for every key it carries', () => {
    expect(mergeRemoteRow({ a: 1, b: 2 }, { a: 9, b: 2 })).toEqual({ a: 9, b: 2 });
  });

  it('preserves a local key the remote row omits entirely', () => {
    const merged = mergeRemoteRow({ a: 1, mood: 4 } as { a: number; mood?: number }, { a: 9 });
    expect(merged).toEqual({ a: 9, mood: 4 });
  });

  it('honours a deliberate clear — an empty array is a value, not an absence', () => {
    const merged = mergeRemoteRow({ gratitudeList: ['coffee'] }, { gratitudeList: [] });
    expect(merged.gratitudeList).toEqual([]);
  });

  it('treats an explicit undefined as "not carried" rather than a clear', () => {
    const merged = mergeRemoteRow({ mood: 4 }, { mood: undefined } as { mood?: number });
    expect(merged.mood).toBe(4);
  });
});
