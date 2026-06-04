import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import type { ThemeMode } from '@/constants/theme';
import { DEFAULT_REMINDER_PREFS, type ReminderPrefs } from '@/constants/reminders';

interface Settings {
  themeMode: ThemeMode;
  hapticsEnabled: boolean;
  gettingStartedDismissed: boolean;
  reminders: ReminderPrefs;
}

interface SettingsState extends Settings {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  set: (patch: Partial<Omit<Settings, 'reminders'>>) => void;
  setReminders: (patch: Partial<ReminderPrefs>) => void;
}

const DEFAULTS: Settings = {
  themeMode: 'system',
  hapticsEnabled: true,
  gettingStartedDismissed: false,
  reminders: DEFAULT_REMINDER_PREFS,
};

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...DEFAULTS,
  hydrated: false,

  async hydrate() {
    const stored = await cache.get<Partial<Settings>>(StorageKeys.settings);
    set({
      ...DEFAULTS,
      ...(stored ?? {}),
      // Merge reminder prefs so new fields pick up defaults across upgrades.
      reminders: { ...DEFAULT_REMINDER_PREFS, ...(stored?.reminders ?? {}) },
      hydrated: true,
    });
  },

  set(patch) {
    set(patch);
    persist(get());
  },

  setReminders(patch) {
    set({ reminders: { ...get().reminders, ...patch } });
    persist(get());
  },
}));

function persist(s: SettingsState) {
  void cache.set(StorageKeys.settings, {
    themeMode: s.themeMode,
    hapticsEnabled: s.hapticsEnabled,
    gettingStartedDismissed: s.gettingStartedDismissed,
    reminders: s.reminders,
  });
}
