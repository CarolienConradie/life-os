jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

import { useSettingsStore } from '@/store/settingsStore';
import type { CustomCategory, Task } from '@/types';

import { bySection, resolveList, taskLists } from './taskLists';

const own = (over: Partial<CustomCategory> = {}): CustomCategory => ({
  id: 'reno',
  label: 'Kitchen reno',
  icon: 'hammer-outline',
  color: '#123456',
  ...over,
});
const task = (id: string, section?: string): Task =>
  ({ id, title: id, category: 'reno', section, createdAt: '2026-10-01T08:00:00.000Z' }) as Task;

describe('task lists (item 12)', () => {
  it('reads the built-ins as changed, then your own, in order', () => {
    const lists = taskLists([
      { id: 'work', label: 'Day job', icon: 'briefcase-outline', color: '#000000', order: 20 },
      own(),
      { id: 'errands', label: 'Errands', icon: 'car-outline', color: '#7A8A9B', archived: true },
    ]);
    expect(lists.map((l) => l.label)).toEqual([
      'Health',
      'Personal',
      'Learning',
      'Social',
      'Finance',
      'Home',
      'Errands',
      'Kitchen reno',
      'Day job',
    ]);
    expect(lists.find((l) => l.id === 'errands')!.archived).toBe(true);
    expect(lists.find((l) => l.id === 'reno')).toMatchObject({ builtIn: false, sections: [] });
  });

  it('stands in for a list no one has any more', () => {
    expect(resolveList('gone', taskLists([]), '#999')).toMatchObject({
      label: 'gone',
      color: '#999',
    });
  });

  it('groups a list’s tasks under its sections, in order — none, or one removed, first', () => {
    const list = taskLists([own({ sections: ['Plan', 'Buy'] })]).find((l) => l.id === 'reno')!;
    const groups = bySection(
      [task('measure', 'Plan'), task('tiles', 'Buy'), task('loose'), task('old', 'Removed')],
      list,
    );
    expect(groups.map((g) => [g.section, g.tasks.map((t) => t.id)])).toEqual([
      [null, ['loose', 'old']],
      ['Plan', ['measure']],
      ['Buy', ['tiles']],
    ]);
    // A list with no sections is just its tasks.
    const plain = taskLists([own()]).find((l) => l.id === 'reno')!;
    expect(bySection([], plain)).toEqual([{ section: null, tasks: [] }]);
  });
});

describe('changing lists', () => {
  beforeEach(() => useSettingsStore.setState({ customTaskCategories: [] }));

  it('keeps a change to a built-in as an entry with its own id', () => {
    useSettingsStore.getState().updateTaskList('work', { label: 'Day job', sections: ['Q4'] });
    expect(useSettingsStore.getState().customTaskCategories).toEqual([
      {
        id: 'work',
        label: 'Day job',
        icon: 'briefcase-outline',
        color: '#6B86A8',
        sections: ['Q4'],
      },
    ]);
    useSettingsStore.getState().updateTaskList('work', { archived: true });
    expect(useSettingsStore.getState().customTaskCategories[0]).toMatchObject({
      label: 'Day job',
      archived: true,
    });
  });

  it('puts the lists in a new order, your own and built-ins alike', () => {
    useSettingsStore.setState({ customTaskCategories: [own()] });
    useSettingsStore.getState().reorderTaskLists(['reno', 'health', 'work']);
    const lists = taskLists(useSettingsStore.getState().customTaskCategories);
    expect(lists.slice(0, 3).map((l) => l.id)).toEqual(['reno', 'health', 'work']);
  });

  it('changes nothing for an id that is no list', () => {
    useSettingsStore.getState().updateTaskList('nope', { label: 'X' });
    expect(useSettingsStore.getState().customTaskCategories).toEqual([]);
  });
});
