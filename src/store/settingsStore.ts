import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import type { ThemeMode } from '@/constants/theme';
import { DEFAULT_REMINDER_PREFS, type ReminderPrefs } from '@/constants/reminders';
import { todayISO } from '@/utils/date';

interface Settings {
  themeMode: ThemeMode;
  hapticsEnabled: boolean;
  gettingStartedDismissed: boolean;
  /** ISO date the weekly review was last completed — drives review cadence. */
  lastWeeklyReviewAt?: string;
  /** ISO date the quarterly review was last completed. */
  lastQuarterlyReviewAt?: string;
  reminders: ReminderPrefs;
}

interface SettingsState extends Settings {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  set: (patch: Partial<Omit<Settings, 'reminders'>>) => void;
  setReminders: (patch: Partial<ReminderPrefs>) => void;
  markWeeklyReviewed: () => void;
  markQuarterlyReviewed: () => void;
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

  markWeeklyReviewed() {
    set({ lastWeeklyReviewAt: todayISO() });
    persist(get());
  },

  markQuarterlyReviewed() {
    set({ lastQuarterlyReviewAt: todayISO() });
    persist(get());
  },
}));

function persist(s: SettingsState) {
  void cache.set(StorageKeys.settings, {
    themeMode: s.themeMode,
    hapticsEnabled: s.hapticsEnabled,
    gettingStartedDismissed: s.gettingStartedDismissed,
    lastWeeklyReviewAt: s.lastWeeklyReviewAt,
    lastQuarterlyReviewAt: s.lastQuarterlyReviewAt,
    reminders: s.reminders,
  });
}
