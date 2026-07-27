import { todayISO } from '@/utils';

import { useJournalStore } from './journalStore';

beforeEach(() => {
  useJournalStore.setState({ entries: [], loaded: true });
});

describe('journal store', () => {
  it('add prepends a trimmed entry stamped with today', async () => {
    await useJournalStore.getState().add({ title: '  Morning  ', body: '  felt good  ' });
    const [e] = useJournalStore.getState().entries;
    expect(e!.title).toBe('Morning');
    expect(e!.body).toBe('felt good');
    expect(e!.date).toBe(todayISO());
  });

  it('add drops a blank title to undefined', async () => {
    await useJournalStore.getState().add({ title: '   ', body: 'x' });
    expect(useJournalStore.getState().entries[0]!.title).toBeUndefined();
  });

  it('update edits body/title and bumps updatedAt', async () => {
    await useJournalStore.getState().add({ body: 'first' });
    const id = useJournalStore.getState().entries[0]!.id;
    const before = useJournalStore.getState().entries[0]!.updatedAt;
    await useJournalStore.getState().update(id, { body: 'second', title: 'T' });
    const after = useJournalStore.getState().entries[0]!;
    expect(after.body).toBe('second');
    expect(after.title).toBe('T');
    expect(after.updatedAt >= before).toBe(true);
  });

  it('remove deletes the entry', async () => {
    await useJournalStore.getState().add({ body: 'gone' });
    const id = useJournalStore.getState().entries[0]!.id;
    await useJournalStore.getState().remove(id);
    expect(useJournalStore.getState().entries).toHaveLength(0);
  });
});
