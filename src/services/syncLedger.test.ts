import {
  __resetSyncLedger,
  noteDeletedLocally,
  noteRestored,
  noteSynced,
  reconcileDeletions,
} from './syncLedger';

interface Row {
  id: string;
}
const row = (id: string): Row => ({ id });

beforeEach(() => __resetSyncLedger());

describe('deleted on another device', () => {
  it('drops a local record the server has confirmed and then lost', () => {
    // Device saw t1 + t2 on a previous load; the phone has since deleted t1.
    noteSynced('tasks', ['t1', 't2']);
    const { local, ghosts } = reconcileDeletions('tasks', [row('t2')], [row('t1'), row('t2')]);
    expect(local.map((r) => r.id)).toEqual(['t2']);
    expect(ghosts).toEqual(['t1']);
  });

  it('keeps a record the server has never confirmed — that is a pending create', () => {
    // t9 was created offline; absence from the list means "not pushed yet".
    const { local, ghosts } = reconcileDeletions('tasks', [row('t2')], [row('t9'), row('t2')]);
    expect(local.map((r) => r.id).sort()).toEqual(['t2', 't9']);
    expect(ghosts).toEqual([]);
  });

  it('distinguishes the two in a single pass', () => {
    noteSynced('tasks', ['gone']);
    const { local, ghosts } = reconcileDeletions(
      'tasks',
      [row('kept')],
      [row('gone'), row('kept'), row('new')],
    );
    expect(local.map((r) => r.id).sort()).toEqual(['kept', 'new']);
    expect(ghosts).toEqual(['gone']);
  });

  it('stops tracking a ghost once it has been dropped', () => {
    noteSynced('tasks', ['t1']);
    reconcileDeletions('tasks', [], [row('t1')]);
    // t1 is re-created later and pushed; it must not be treated as a ghost again.
    const second = reconcileDeletions('tasks', [], [row('t1')]);
    expect(second.ghosts).toEqual([]);
    expect(second.local.map((r) => r.id)).toEqual(['t1']);
  });

  it('keeps entity ledgers separate', () => {
    noteSynced('habits', ['shared']);
    const { ghosts } = reconcileDeletions('tasks', [], [row('shared')]);
    expect(ghosts).toEqual([]);
  });
});

describe('deleted here, delete not yet landed', () => {
  it('ignores a row the server still returns for a locally-deleted record', () => {
    noteSynced('tasks', ['t1']);
    noteDeletedLocally('tasks', 't1');
    // The delete op is still queued, so the server list still has t1.
    const { remote, local } = reconcileDeletions('tasks', [row('t1'), row('t2')], [row('t2')]);
    expect(remote.map((r) => r.id)).toEqual(['t2']);
    expect(local.map((r) => r.id)).toEqual(['t2']);
  });

  it('does not resurrect it as a ghost of itself', () => {
    noteSynced('tasks', ['t1']);
    noteDeletedLocally('tasks', 't1');
    const { ghosts } = reconcileDeletions('tasks', [row('t1')], []);
    expect(ghosts).toEqual([]);
  });

  it('retires the tombstone once the server stops returning the row', () => {
    noteDeletedLocally('tasks', 't1');
    reconcileDeletions('tasks', [], []);
    // Tombstone spent: a genuinely new record reusing that id would survive.
    const { remote } = reconcileDeletions('tasks', [row('t1')], []);
    expect(remote.map((r) => r.id)).toEqual(['t1']);
  });

  it('keeps the tombstone while the row is still there', () => {
    noteDeletedLocally('tasks', 't1');
    reconcileDeletions('tasks', [row('t1')], []);
    const again = reconcileDeletions('tasks', [row('t1')], []);
    expect(again.remote).toEqual([]);
  });

  it('undo lifts the tombstone', () => {
    noteDeletedLocally('tasks', 't1');
    noteRestored('tasks', 't1');
    const { remote } = reconcileDeletions('tasks', [row('t1')], [row('t1')]);
    expect(remote.map((r) => r.id)).toEqual(['t1']);
  });
});

describe('the round trip that was broken', () => {
  it('a delete on one device sticks on the other instead of being re-uploaded', () => {
    // Desktop has loaded t1 before, so it is confirmed.
    noteSynced('tasks', ['t1']);
    // Phone deletes t1. Desktop loads: the server no longer returns it.
    const { local, remote } = reconcileDeletions('tasks', [], [row('t1')]);
    // It is gone locally, and — crucially — not in the set that gets re-pushed.
    expect(local).toEqual([]);
    expect(remote).toEqual([]);
  });

  it('leaves an ordinary unchanged record completely alone', () => {
    noteSynced('tasks', ['t1']);
    const { local, remote, ghosts } = reconcileDeletions('tasks', [row('t1')], [row('t1')]);
    expect(local.map((r) => r.id)).toEqual(['t1']);
    expect(remote.map((r) => r.id)).toEqual(['t1']);
    expect(ghosts).toEqual([]);
  });

  it('a first-ever load confirms everything without dropping anything', () => {
    const { local, ghosts } = reconcileDeletions('tasks', [row('a'), row('b')], []);
    expect(ghosts).toEqual([]);
    expect(local).toEqual([]);
    noteSynced('tasks', ['a', 'b']);
    // Now a genuine remote delete is detectable.
    expect(reconcileDeletions('tasks', [row('a')], [row('a'), row('b')]).ghosts).toEqual(['b']);
  });
});
