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

export type DashboardSectionId =
  | 'suggestions'
  | 'hero'
  | 'morning'
  | 'checkin'
  | 'evening'
  | 'routine'
  | 'tasks'
  | 'cycle'
  | 'habits'
  | 'goals';

export interface DashboardSectionPref {
  id: DashboardSectionId;
  enabled: boolean;
  order: number;
}

export const DEFAULT_DASHBOARD_SECTIONS: DashboardSectionPref[] = [
  { id: 'suggestions', enabled: true, order: 0 },
  { id: 'hero', enabled: true, order: 1 },
  { id: 'morning', enabled: true, order: 2 },
  { id: 'checkin', enabled: true, order: 3 },
  { id: 'evening', enabled: true, order: 4 },
  { id: 'routine', enabled: true, order: 5 },
  { id: 'tasks', enabled: true, order: 6 },
  { id: 'cycle', enabled: true, order: 7 },
  { id: 'habits', enabled: true, order: 8 },
  { id: 'goals', enabled: true, order: 9 },
];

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
  dashboardSections: DashboardSectionPref[];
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
  toggleDashboardSection: (id: DashboardSectionId) => void;
  reorderDashboardSection: (id: DashboardSectionId, direction: 'up' | 'down') => void;
  resetDashboard: () => void;
}

const DEFAULTS: Settings = {
  themeMode: 'system',
  hapticsEnabled: true,
  gettingStartedDismissed: false,
  reminders: DEFAULT_REMINDER_PREFS,
  customTaskCategories: [],
  customHabitCategories: [],
  dashboardSections: DEFAULT_DASHBOARD_SECTIONS,
};

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...DEFAULTS,
  hydrated: false,

  async hydrate() {
    const stored = await cache.get<Partial<Settings>>(StorageKeys.settings);
    // Merge dashboard sections so any newly-added section appears even after upgrades.
    const storedSections = stored?.dashboardSections ?? [];
    const mergedSections: DashboardSectionPref[] = DEFAULT_DASHBOARD_SECTIONS.map((d) => {
      const found = storedSections.find((s) => s.id === d.id);
      return found ?? d;
    });
    set({
      ...DEFAULTS,
      ...(stored ?? {}),
      // Merge reminder prefs so new fields pick up defaults across upgrades.
      reminders: { ...DEFAULT_REMINDER_PREFS, ...(stored?.reminders ?? {}) },
      dashboardSections: mergedSections,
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

  toggleDashboardSection(id) {
    const next = get().dashboardSections.map((s) =>
      s.id === id ? { ...s, enabled: !s.enabled } : s
    );
    set({ dashboardSections: next });
    persist(get());
  },

  reorderDashboardSection(id, direction) {
    const sorted = [...get().dashboardSections].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((s) => s.id === id);
    if (idx < 0) return;
    const swapWith = direction === 'up' ? idx - 1 : idx + 1;
    if (swapWith < 0 || swapWith >= sorted.length) return;
    const aOrder = sorted[idx]!.order;
    const bOrder = sorted[swapWith]!.order;
    const next = get().dashboardSections.map((s) => {
      if (s.id === sorted[idx]!.id) return { ...s, order: bOrder };
      if (s.id === sorted[swapWith]!.id) return { ...s, order: aOrder };
      return s;
    });
    set({ dashboardSections: next });
    persist(get());
  },

  resetDashboard() {
    set({ dashboardSections: DEFAULT_DASHBOARD_SECTIONS });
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
    dashboardSections: s.dashboardSections,
  });
}
