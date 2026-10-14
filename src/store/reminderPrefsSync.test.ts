import { DEFAULT_REMINDER_PREFS, type ReminderPrefs } from '@/constants/reminders';
import { mapProfile, profileToRow } from '@/services/mappers';

import { registerReminderPrefsSync, useSettingsStore } from './settingsStore';

/**
 * Reminder preferences travel with the account, newer winning, because any
 * signed-in device may upload the push plan and they must all plan alike.
 */

const pushed: ReminderPrefs[] = [];

beforeAll(() => {
  registerReminderPrefsSync((prefs) => pushed.push(prefs));
});

beforeEach(() => {
  pushed.length = 0;
  useSettingsStore.setState({ reminders: { ...DEFAULT_REMINDER_PREFS } });
});

describe('reminder preferences on the account', () => {
  it('are stamped and pushed up when changed on this device', () => {
    useSettingsStore.getState().setReminders({ enabled: true, checkinTime: '19:30' });
    const local = useSettingsStore.getState().reminders;
    expect(local.updatedAt).toEqual(expect.any(String));
    expect(pushed).toEqual([local]);
  });

  it('take the account’s copy at sign-in when it is newer', () => {
    useSettingsStore.setState({
      reminders: { ...DEFAULT_REMINDER_PREFS, updatedAt: '2026-10-01T08:00:00.000Z' },
    });
    useSettingsStore.getState().mergeRemoteReminderPrefs({
      enabled: true,
      checkinTime: '21:15',
      updatedAt: '2026-10-10T08:00:00.000Z',
    });
    const now = useSettingsStore.getState().reminders;
    expect(now.enabled).toBe(true);
    expect(now.checkinTime).toBe('21:15');
    expect(now.reflectionTime).toBe(DEFAULT_REMINDER_PREFS.reflectionTime);
    expect(pushed).toEqual([]);
  });

  it('push this device’s copy up when it is the newer one', () => {
    useSettingsStore.setState({
      reminders: {
        ...DEFAULT_REMINDER_PREFS,
        enabled: true,
        updatedAt: '2026-10-12T08:00:00.000Z',
      },
    });
    useSettingsStore.getState().mergeRemoteReminderPrefs({
      enabled: false,
      updatedAt: '2026-10-01T08:00:00.000Z',
    });
    expect(useSettingsStore.getState().reminders.enabled).toBe(true);
    expect(pushed).toHaveLength(1);
  });

  it('leave a device that never set them on the account’s, or on the defaults', () => {
    useSettingsStore.getState().mergeRemoteReminderPrefs(null);
    expect(useSettingsStore.getState().reminders).toEqual(DEFAULT_REMINDER_PREFS);
    expect(pushed).toEqual([]);
  });

  it('cross the wire through the profile row', () => {
    const prefs = { ...DEFAULT_REMINDER_PREFS, enabled: true, updatedAt: '2026-10-12T08:00:00Z' };
    const row = profileToRow({ reminderPrefs: prefs as unknown as Record<string, unknown> });
    expect(row.reminder_prefs).toEqual(prefs);
    const profile = mapProfile({
      id: 'u',
      email: 'a@b.c',
      display_name: 'A',
      focus_areas: [],
      preferred_routine_times: [],
      habit_goal: 3,
      wellness_priorities: [],
      custom_affirmations: [],
      favorite_affirmations: [],
      custom_categories: null,
      reminder_prefs: row.reminder_prefs,
      onboarding_complete: true,
      created_at: '2026-10-01T08:00:00Z',
      updated_at: '2026-10-12T08:00:00Z',
    });
    expect(profile.reminderPrefs).toEqual(prefs);
  });
});
