import { fallbackRoutineTypeMeta } from '@/constants/routines';
import { mapCustomCategories } from '@/services/mappers';

import { useSettingsStore } from './settingsStore';

const cat = (id: string, label: string) => ({ id, label, icon: 'star-outline', color: '#7E9B8A' });

beforeEach(() => {
  useSettingsStore.setState({
    customTaskCategories: [],
    customHabitCategories: [],
    customRoutineTypes: [],
  });
});

describe('mergeRemoteCustomCategories', () => {
  it('adopts categories created on another device', () => {
    useSettingsStore.getState().mergeRemoteCustomCategories({
      task: [cat('t1', 'Admin')],
      habit: [cat('h1', 'Recovery')],
      routine: [cat('r1', 'Deep work')],
    });
    const s = useSettingsStore.getState();
    expect(s.customTaskCategories).toEqual([cat('t1', 'Admin')]);
    expect(s.customHabitCategories).toEqual([cat('h1', 'Recovery')]);
    expect(s.customRoutineTypes).toEqual([cat('r1', 'Deep work')]);
  });

  it('keeps local-only categories rather than letting the remote copy erase them', () => {
    useSettingsStore.setState({ customRoutineTypes: [cat('r-local', 'Studio time')] });
    useSettingsStore
      .getState()
      .mergeRemoteCustomCategories({ task: [], habit: [], routine: [cat('r1', 'Deep work')] });
    expect(
      useSettingsStore
        .getState()
        .customRoutineTypes.map((c) => c.id)
        .sort(),
    ).toEqual(['r-local', 'r1']);
  });

  it('lets a local edit win over a staler remote copy of the same id', () => {
    useSettingsStore.setState({ customTaskCategories: [cat('t1', 'Renamed here')] });
    useSettingsStore
      .getState()
      .mergeRemoteCustomCategories({ task: [cat('t1', 'Old name')], habit: [], routine: [] });
    expect(useSettingsStore.getState().customTaskCategories).toEqual([cat('t1', 'Renamed here')]);
  });

  it('handles an account that has never stored categories', () => {
    useSettingsStore.setState({ customHabitCategories: [cat('h1', 'Recovery')] });
    useSettingsStore.getState().mergeRemoteCustomCategories({ task: [], habit: [], routine: [] });
    expect(useSettingsStore.getState().customHabitCategories).toEqual([cat('h1', 'Recovery')]);
  });
});

describe('mapCustomCategories', () => {
  it('normalises a pre-migration empty object to the full shape', () => {
    expect(mapCustomCategories({})).toEqual({ task: [], habit: [], routine: [] });
    expect(mapCustomCategories(null)).toEqual({ task: [], habit: [], routine: [] });
  });

  it('drops malformed entries instead of surfacing them to the UI', () => {
    const mapped = mapCustomCategories({
      task: [cat('t1', 'Admin'), { label: 'no id' }, null, 'nope'],
      habit: 'not an array',
    });
    expect(mapped.task).toEqual([cat('t1', 'Admin')]);
    expect(mapped.habit).toEqual([]);
  });
});

describe('fallbackRoutineTypeMeta', () => {
  it('never shows a raw uuid as a label', () => {
    const meta = fallbackRoutineTypeMeta('7c1f9a20-3b4d-4e51-9a62-8d0f5c2b1e33');
    expect(meta.label).toBe('Custom');
  });

  it('still title-cases a readable id', () => {
    expect(fallbackRoutineTypeMeta('fitness').label).toBe('Fitness');
  });
});
