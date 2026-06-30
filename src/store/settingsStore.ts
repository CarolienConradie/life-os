import { create } from 'zustand';

import { cache, StorageKeys } from '@/services/storage';
import type { ThemeMode } from '@/constants/theme';
import { DEFAULT_REMINDER_PREFS, type ReminderPrefs } from '@/constants/reminders';
import { todayISO } from '@/utils/date';

export interface CustomCategory {
  id: string;
  label: string;
  icon: string;
  color: string;
}

interface Settings {
  themeMode: ThemeMode;
  hapticsEnabled: boolean;
  gettingStartedDismissed: boolean;
  /** ISO date the weekly review was last completed — drives review cadence. */
  lastWeeklyReviewAt?: string;
  /** ISO date the quarterly review was last completed. */
  lastQuarterlyReviewAt?: string;
  /** ISO date until which review nudges should be hidden (snooze). */
  reviewSnoozedUntil?: string;
  /** ISO date until which getting-started nudge should be hidden (snooze). */
  gettingStartedSnoozedUntil?: string;
  reminders: ReminderPrefs;
  customTaskCategories: CustomCategory[];
  customHabitCategories: CustomCategory[];
}

interface SettingsState extends Settings {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  set: (patch: Partial<Omit<Settings, 'reminders'>>) => void;
  setReminders: (patch: Partial<ReminderPrefs>) => void;
  markWeeklyReviewed: () => void;
  markQuarterlyReviewed: () => void;
  addTaskCategory: (cat: CustomCategory) => void;
  removeTaskCategory: (id: string) => void;
  addHabitCategory: (cat: CustomCategory) => void;
  removeHabitCategory: (id: string) => void;
}

const DEFAULTS: Settings = {
  themeMode: 'system',
  hapticsEnabled: true,
  gettingStartedDismissed: false,
  reminders: DEFAULT_REMINDER_PREFS,
  customTaskCategories: [],
  customHabitCategories: [],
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

  addTaskCategory(cat) {
    set({ customTaskCategories: [...get().customTaskCategories, cat] });
    persist(get());
  },
  removeTaskCategory(id) {
    set({ customTaskCategories: get().customTaskCategories.filter((c) => c.id !== id) });
    persist(get());
  },
  addHabitCategory(cat) {
    set({ customHabitCategories: [...get().customHabitCategories, cat] });
    persist(get());
  },
  removeHabitCategory(id) {
    set({ customHabitCategories: get().customHabitCategories.filter((c) => c.id !== id) });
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
    reviewSnoozedUntil: s.reviewSnoozedUntil,
    gettingStartedSnoozedUntil: s.gettingStartedSnoozedUntil,
    reminders: s.reminders,
    customTaskCategories: s.customTaskCategories,
    customHabitCategories: s.customHabitCategories,
  });
}
