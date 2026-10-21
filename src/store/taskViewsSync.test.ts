jest.mock('@/services/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));

import { mapProfile, profileToRow } from '@/services/mappers';
import type { ProfileRow } from '@/types/database';

import { registerTaskViewsSync, type SavedTaskFilter, useSettingsStore } from './settingsStore';

const view = (id: string, name = id): SavedTaskFilter => ({
  id,
  name,
  view: 'today',
  sort: 'due',
  category: 'all',
});

const pushed: { views: SavedTaskFilter[]; updatedAt: string }[] = [];
registerTaskViewsSync((v) => pushed.push(v));

beforeEach(() => {
  pushed.length = 0;
  useSettingsStore.setState({ savedTaskFilters: [], savedTaskFiltersUpdatedAt: undefined });
});

describe('saved views on the account (0070)', () => {
  it('goes up when one is saved or removed', () => {
    useSettingsStore.getState().addSavedTaskFilter(view('a', 'Work today'));
    expect(pushed).toHaveLength(1);
    expect(pushed[0]!.views.map((v) => v.name)).toEqual(['Work today']);
    useSettingsStore.getState().removeSavedTaskFilter('a');
    expect(pushed[1]!.views).toEqual([]);
  });

  it('takes the account’s copy when it’s newer', () => {
    useSettingsStore.setState({
      savedTaskFilters: [view('old')],
      savedTaskFiltersUpdatedAt: '2026-10-20T08:00:00.000Z',
    });
    useSettingsStore.getState().mergeRemoteTaskViews({
      views: [view('laptop', 'From the laptop') as unknown as Record<string, unknown>],
      updatedAt: '2026-10-21T08:00:00.000Z',
    });
    expect(useSettingsStore.getState().savedTaskFilters.map((v) => v.name)).toEqual([
      'From the laptop',
    ]);
    expect(pushed).toEqual([]);
  });

  it('sends this device’s up when they changed since', () => {
    useSettingsStore.setState({
      savedTaskFilters: [view('phone')],
      savedTaskFiltersUpdatedAt: '2026-10-21T09:00:00.000Z',
    });
    useSettingsStore.getState().mergeRemoteTaskViews({
      views: [],
      updatedAt: '2026-10-21T08:00:00.000Z',
    });
    expect(pushed[0]!.views.map((v) => v.id)).toEqual(['phone']);
  });

  it('on a device’s first sync, keeps both its views and the account’s', () => {
    useSettingsStore.setState({ savedTaskFilters: [view('here'), view('both')] });
    useSettingsStore.getState().mergeRemoteTaskViews({
      views: [view('both'), view('there')] as unknown as Record<string, unknown>[],
      updatedAt: '2026-10-21T08:00:00.000Z',
    });
    expect(useSettingsStore.getState().savedTaskFilters.map((v) => v.id)).toEqual([
      'both',
      'there',
      'here',
    ]);
    expect(pushed[0]!.views.map((v) => v.id)).toEqual(['both', 'there', 'here']);
  });

  it('puts views saved before they went on the account up, and keeps a broken one out', () => {
    useSettingsStore.setState({ savedTaskFilters: [view('here')] });
    useSettingsStore.getState().mergeRemoteTaskViews(null);
    expect(pushed[0]!.views.map((v) => v.id)).toEqual(['here']);

    useSettingsStore.setState({ savedTaskFilters: [], savedTaskFiltersUpdatedAt: undefined });
    useSettingsStore.getState().mergeRemoteTaskViews({
      views: [{ id: 'x', name: 'No view' }, view('ok') as unknown as Record<string, unknown>],
      updatedAt: '2026-10-21T08:00:00.000Z',
    });
    expect(useSettingsStore.getState().savedTaskFilters.map((v) => v.id)).toEqual(['ok']);
  });

  it('reads the account’s copy only when whole, and writes it only when there is one', () => {
    const row = {
      id: 'u',
      task_views: { views: [view('a')], updatedAt: 'T' },
    } as unknown as ProfileRow;
    expect(mapProfile(row).taskViews).toEqual({ views: [view('a')], updatedAt: 'T' });
    expect(
      mapProfile({ ...row, task_views: { views: 'no' } } as unknown as ProfileRow).taskViews,
    ).toBeNull();
    expect(
      mapProfile({ ...row, task_views: undefined } as unknown as ProfileRow).taskViews,
    ).toBeNull();
    expect(profileToRow({ displayName: 'A' })).not.toHaveProperty('task_views');
    expect(profileToRow({ taskViews: { views: [], updatedAt: 'T' } })).toMatchObject({
      task_views: { views: [], updatedAt: 'T' },
    });
  });
});
