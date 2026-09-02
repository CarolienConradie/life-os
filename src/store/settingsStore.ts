import { create } from 'zustand';

import { DEFAULT_REMINDER_PREFS, type ReminderPrefs } from '@/constants/reminders';
import type { TaskSortKey } from '@/constants/tasks';
import type { ThemeMode } from '@/constants/theme';
import { cache, StorageKeys } from '@/services/storage';
import type { CustomCategories, CustomCategory } from '@/types';
import { todayISO } from '@/utils/date';

// Re-exported for the many call sites that already import the shape from here.
// It now lives in `@/types` because the profile carries it over the wire.
export type { CustomCategories, CustomCategory };

/**
 * Pushes the user's categories up to their profile so a second device resolves
 * the same ids. Registered by `registerCustomCategoriesSync` at bootstrap —
 * injected rather than imported so this store stays free of a dependency on the
 * auth store (which reads *this* store when a profile arrives).
 */
type CustomCategoriesPusher = (categories: CustomCategories) => void;
let pushCustomCategories: CustomCategoriesPusher | null = null;

export function registerCustomCategoriesSync(push: CustomCategoriesPusher) {
  pushCustomCategories = push;
}

/** Union of two category lists; the local entry wins when both hold an id
 *  (a rename made here shouldn't be undone by a staler remote copy). */
function unionCategories(local: CustomCategory[], remote: CustomCategory[]): CustomCategory[] {
  const byId = new Map(remote.map((c) => [c.id, c]));
  for (const c of local) byId.set(c.id, c);
  return Array.from(byId.values());
}

export type CelebrationIntensity = 'off' | 'subtle' | 'full';

export interface FeedbackPrefs {
  sounds: boolean;
  animations: boolean;
  celebrationIntensity: CelebrationIntensity;
}

export const DEFAULT_FEEDBACK_PREFS: FeedbackPrefs = {
  sounds: true,
  animations: true,
  celebrationIntensity: 'subtle',
};

export type AppModule =
  | 'tasks'
  | 'habits'
  | 'routines'
  | 'goals'
  | 'morning'
  | 'evening'
  | 'wellness'
  | 'cycle'
  | 'shopping'
  | 'medication'
  | 'analytics';

/**
 * The full module registry.
 *
 * `core: true` marks a module as part of the shipped product. LifeOS revolves
 * around six experiences — Habits, Routines, Tasks, Mood, Morning Review and
 * Evening Reflection — and Mood is unconditional (it has no flag), so the five
 * flagged core modules below are the whole surface area.
 *
 * Non-core modules stay fully present in the repo: their screens, stores,
 * services and tests all still compile and run. They are simply unreachable —
 * `enabledModules` can never contain them (see `coreOnly`), which removes them
 * from navigation, the web sidebar, the dashboard and the bootstrap load.
 *
 * To revive a feature: flip its `core` to `true` and re-register its route in
 * `AppNavigator`. Nothing has to be un-commented or resurrected from git.
 */
export const ALL_MODULES: {
  id: AppModule;
  label: string;
  icon: string;
  defaultOn: boolean;
  core: boolean;
}[] = [
  { id: 'tasks', label: 'Tasks', icon: 'checkmark-circle-outline', defaultOn: true, core: true },
  { id: 'habits', label: 'Habits', icon: 'repeat-outline', defaultOn: true, core: true },
  { id: 'routines', label: 'Routines', icon: 'time-outline', defaultOn: true, core: true },
  {
    id: 'morning',
    label: 'Morning mindset',
    icon: 'partly-sunny-outline',
    defaultOn: true,
    core: true,
  },
  { id: 'evening', label: 'Evening reflection', icon: 'moon-outline', defaultOn: true, core: true },
  { id: 'goals', label: 'Goals', icon: 'flag-outline', defaultOn: false, core: false },
  {
    id: 'wellness',
    label: 'Wellness check-ins',
    icon: 'heart-circle-outline',
    defaultOn: false,
    core: false,
  },
  { id: 'cycle', label: 'Cycle tracking', icon: 'leaf-outline', defaultOn: false, core: false },
  { id: 'shopping', label: 'Shopping', icon: 'basket-outline', defaultOn: false, core: false },
  { id: 'medication', label: 'Medication', icon: 'medical-outline', defaultOn: false, core: false },
  {
    id: 'analytics',
    label: 'Insights',
    icon: 'stats-chart-outline',
    defaultOn: false,
    core: false,
  },
];

/** Ids of the modules that ship. The single source of truth for product scope. */
export const CORE_MODULES: AppModule[] = ALL_MODULES.filter((m) => m.core).map((m) => m.id);

export function isCoreModule(id: AppModule): boolean {
  return CORE_MODULES.includes(id);
}

/** The modules a user may toggle in Settings. Non-core modules aren't offered. */
export const SETTINGS_MODULES = ALL_MODULES.filter((m) => m.core);

/** Drops any non-core module. Applied on hydrate and on every toggle so a
 *  stored preference from an older build can't resurrect a retired feature. */
function coreOnly(modules: AppModule[]): AppModule[] {
  return modules.filter(isCoreModule);
}

/** Remembered Tasks-screen controls, so a visit lands where the user left off
 *  instead of resetting to Today · Due · All. Search stays transient. */
export type TaskViewPref = 'today' | 'upcoming' | 'all' | 'completed';
export interface TaskPrefs {
  view: TaskViewPref;
  sort: TaskSortKey;
  /** 'all' or a (built-in or custom) task category id. */
  category: string;
  /** Active tag filter; undefined means "no tag filter". */
  tag?: string;
}
export const DEFAULT_TASK_PREFS: TaskPrefs = { view: 'today', sort: 'due', category: 'all' };

/**
 * Routines-screen density. 'compact' collapses each routine to one line — a
 * scannable index of the day's anchors; 'detailed' keeps every step inline so
 * they can be ticked off without opening the player. Compact is the default:
 * a handful of multi-step routines turned the screen into a wall of steps that
 * had to be scrolled past to find anything.
 */
export type RoutineDensity = 'compact' | 'detailed';
export const DEFAULT_ROUTINE_DENSITY: RoutineDensity = 'compact';

/** A named, one-tap snapshot of the Tasks-screen filters (view + category + sort
 *  + tag). Search is never captured — it's a transient query, not a view. */
export interface SavedTaskFilter {
  id: string;
  name: string;
  view: TaskViewPref;
  sort: TaskSortKey;
  category: string;
  tag?: string;
}

export type WeekStartDay = 0 | 1 | 6; // Sun, Mon, Sat

export interface DateTimePrefs {
  weekStartDay: WeekStartDay;
  use24Hour: boolean;
  /**
   * The day-planning window, as minutes from midnight. The Plan timeline uses
   * it as the free-time baseline and as the range auto-schedule fills into.
   * Was hard-coded to 09:00–21:00, which quietly excluded early risers' and
   * night owls' real hours from planning.
   */
  dayStartMinutes: number;
  dayEndMinutes: number;
}

export const DEFAULT_DAY_START_MINUTES = 9 * 60;
export const DEFAULT_DAY_END_MINUTES = 21 * 60;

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

/**
 * Dashboard sections that are not part of the core product.
 *
 * `cycle` and `goals` render retired modules. `suggestions` (the NudgeTray) is
 * a prompt surface for weekly review and values — both retired — and it was
 * already `enabled: false` by default. The ids stay in `DashboardSectionId` so
 * a stored preference containing one still typechecks; they are filtered out of
 * the effective section list on hydrate.
 */
const RETIRED_SECTIONS: DashboardSectionId[] = ['suggestions', 'cycle', 'goals'];

export function isCoreSection(id: DashboardSectionId): boolean {
  return !RETIRED_SECTIONS.includes(id);
}

// Section defaults for the redesigned Today (§7):
//   - 'suggestions' (NudgeTray) is off — its review/getting-started content
//     folds into Up Next as low-priority items.
//   - 'hero' stays on but now renders the compact 3-pill stat row (formerly a
//     92-point progress ring).
// Existing users' stored preferences are preserved by hydrate(); this only
// affects new sign-ups and users who tap "reset dashboard".
export const DEFAULT_DASHBOARD_SECTIONS: DashboardSectionPref[] = [
  { id: 'suggestions', enabled: false, order: 0 },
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
  lastWeeklyReviewAt?: string;
  lastQuarterlyReviewAt?: string;
  reviewSnoozedUntil?: string;
  /**
   * "Go easy on me" — ISO date of the last day grace applies (inclusive).
   *
   * Grace used to be derived purely from cycle phase, which meant it could
   * never turn on in the shipped app: period logging lives on a retired route,
   * so `cycleStore` was always empty and the streak forgiveness never fired.
   * This is the manual input — available to everyone, whether or not they
   * track a cycle — and it composes with the cycle-derived signal rather than
   * replacing it.
   *
   * Stored as an explicit `[graceFrom, graceUntil]` window rather than an end
   * date alone: a streak has to ask "was *that* day forgiven", and an end date
   * on its own would answer yes for all of history.
   */
  graceFrom?: string;
  graceUntil?: string;
  gettingStartedSnoozedUntil?: string;
  reminders: ReminderPrefs;
  feedback: FeedbackPrefs;
  enabledModules: AppModule[];
  /** Bumped when the set of default-on modules changes so hydrate can auto-add
   *  newly-introduced ones to existing users without overriding their opt-outs. */
  moduleSchemaVersion: number;
  dateTimePrefs: DateTimePrefs;
  /** JS weekday number for the weekly reflection review (0=Sun … 6=Sat). Default Sunday (0). */
  weeklyReviewDay: number;
  customTaskCategories: CustomCategory[];
  customHabitCategories: CustomCategory[];
  customRoutineTypes: CustomCategory[];
  dashboardSections: DashboardSectionPref[];
  taskPrefs: TaskPrefs;
  savedTaskFilters: SavedTaskFilter[];
  routineDensity: RoutineDensity;
  /**
   * Whether Analytics may send its *already-computed, already-gated* sentences
   * to the `phrase-findings` function for a plain-language summary.
   *
   * Off by default, and deliberately opt-in rather than opt-out: it is the only
   * feature in the app that sends anything to a third party, and a default-on
   * switch would make that decision on the user's behalf. The figures never
   * leave regardless — only the finished sentences already on screen — but
   * "some text goes to Google" is a choice to be asked about, not assumed.
   */
  plainLanguageSummaries: boolean;
}

interface SettingsState extends Settings {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  set: (patch: Partial<Omit<Settings, 'reminders' | 'feedback' | 'dateTimePrefs'>>) => void;
  setReminders: (patch: Partial<ReminderPrefs>) => void;
  setFeedback: (patch: Partial<FeedbackPrefs>) => void;
  setDateTimePrefs: (patch: Partial<DateTimePrefs>) => void;
  setTaskPrefs: (patch: Partial<TaskPrefs>) => void;
  setRoutineDensity: (density: RoutineDensity) => void;
  addSavedTaskFilter: (filter: SavedTaskFilter) => void;
  removeSavedTaskFilter: (id: string) => void;
  toggleModule: (id: AppModule) => void;
  isModuleEnabled: (id: AppModule) => boolean;
  markWeeklyReviewed: () => void;
  markQuarterlyReviewed: () => void;
  addTaskCategory: (cat: CustomCategory) => void;
  removeTaskCategory: (id: string) => void;
  addHabitCategory: (cat: CustomCategory) => void;
  removeHabitCategory: (id: string) => void;
  addRoutineType: (cat: CustomCategory) => void;
  removeRoutineType: (id: string) => void;
  /** Fold the categories stored on the account into the local set. Called when a
   *  profile arrives so categories created on another device resolve here. */
  mergeRemoteCustomCategories: (remote: CustomCategories) => void;
  toggleDashboardSection: (id: DashboardSectionId) => void;
  reorderDashboardSection: (id: DashboardSectionId, direction: 'up' | 'down') => void;
  /** Move a section to a specific position in the enabled + disabled ordering. */
  moveDashboardSection: (id: DashboardSectionId, toIndex: number) => void;
  resetDashboard: () => void;
}

const DEFAULT_ENABLED_MODULES: AppModule[] = coreOnly(
  ALL_MODULES.filter((m) => m.defaultOn).map((m) => m.id),
);

/** Bumped whenever a NEW module is flipped to defaultOn. Existing users with a
 *  stored version < this get the newly-introduced default-on modules merged
 *  into their enabledModules on next hydrate. Their explicit opt-outs of older
 *  modules are preserved. */
const CURRENT_MODULE_SCHEMA_VERSION = 2;

const DEFAULTS: Settings = {
  themeMode: 'system',
  hapticsEnabled: true,
  gettingStartedDismissed: false,
  reminders: DEFAULT_REMINDER_PREFS,
  feedback: DEFAULT_FEEDBACK_PREFS,
  enabledModules: DEFAULT_ENABLED_MODULES,
  moduleSchemaVersion: CURRENT_MODULE_SCHEMA_VERSION,
  dateTimePrefs: {
    weekStartDay: 1,
    use24Hour: false,
    dayStartMinutes: DEFAULT_DAY_START_MINUTES,
    dayEndMinutes: DEFAULT_DAY_END_MINUTES,
  },
  weeklyReviewDay: 0,
  customTaskCategories: [],
  customHabitCategories: [],
  customRoutineTypes: [],
  dashboardSections: DEFAULT_DASHBOARD_SECTIONS.filter((s) => isCoreSection(s.id)),
  taskPrefs: DEFAULT_TASK_PREFS,
  plainLanguageSummaries: false,
  savedTaskFilters: [],
  routineDensity: DEFAULT_ROUTINE_DENSITY,
};

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...DEFAULTS,
  hydrated: false,

  async hydrate() {
    const stored = await cache.get<Partial<Settings>>(StorageKeys.settings);
    // Merge dashboard sections so any newly-added section appears even after upgrades.
    const storedSections = stored?.dashboardSections ?? [];
    const mergedSections: DashboardSectionPref[] = DEFAULT_DASHBOARD_SECTIONS.filter((d) =>
      isCoreSection(d.id),
    ).map((d) => {
      const found = storedSections.find((s) => s.id === d.id);
      return found ?? d;
    });

    // One-time migration: for users whose stored schema is older than the
    // current, add any default-on modules missing from their enabled list.
    // Preserves any explicit opt-outs made prior to the migration by only
    // firing once per schema bump.
    const storedVersion = stored?.moduleSchemaVersion ?? 0;
    let mergedModules = stored?.enabledModules ?? DEFAULT_ENABLED_MODULES;
    if (storedVersion < CURRENT_MODULE_SCHEMA_VERSION) {
      const missing = DEFAULT_ENABLED_MODULES.filter((m) => !mergedModules.includes(m));
      if (missing.length > 0) mergedModules = [...mergedModules, ...missing];
    }
    // A build that ships fewer modules than the one that wrote this cache must
    // not resurrect a retired feature from a stale preference.
    mergedModules = coreOnly(mergedModules);

    const next: SettingsState = {
      ...DEFAULTS,
      ...(stored ?? {}),
      reminders: { ...DEFAULT_REMINDER_PREFS, ...(stored?.reminders ?? {}) },
      feedback: { ...DEFAULT_FEEDBACK_PREFS, ...(stored?.feedback ?? {}) },
      enabledModules: mergedModules,
      moduleSchemaVersion: CURRENT_MODULE_SCHEMA_VERSION,
      dateTimePrefs: {
        weekStartDay: 1,
        use24Hour: false,
        dayStartMinutes: DEFAULT_DAY_START_MINUTES,
        dayEndMinutes: DEFAULT_DAY_END_MINUTES,
        ...(stored?.dateTimePrefs ?? {}),
      },
      taskPrefs: { ...DEFAULT_TASK_PREFS, ...(stored?.taskPrefs ?? {}) },
      routineDensity: stored?.routineDensity ?? DEFAULT_ROUTINE_DENSITY,
      dashboardSections: mergedSections,
      hydrated: true,
    } as SettingsState;
    set(next);
    // Persist the migration so it only runs once per schema bump.
    if (storedVersion < CURRENT_MODULE_SCHEMA_VERSION) persist(get());
  },

  set(patch) {
    set(patch);
    persist(get());
  },

  setReminders(patch) {
    set({ reminders: { ...get().reminders, ...patch } });
    persist(get());
  },

  setFeedback(patch) {
    set({ feedback: { ...get().feedback, ...patch } });
    persist(get());
  },

  setDateTimePrefs(patch) {
    set({ dateTimePrefs: { ...get().dateTimePrefs, ...patch } });
    persist(get());
  },

  setTaskPrefs(patch) {
    set({ taskPrefs: { ...get().taskPrefs, ...patch } });
    persist(get());
  },

  setRoutineDensity(density) {
    set({ routineDensity: density });
    persist(get());
  },

  addSavedTaskFilter(filter) {
    set({ savedTaskFilters: [...get().savedTaskFilters, filter] });
    persist(get());
  },
  removeSavedTaskFilter(id) {
    set({ savedTaskFilters: get().savedTaskFilters.filter((f) => f.id !== id) });
    persist(get());
  },

  toggleModule(id) {
    // Non-core modules aren't part of the product surface; ignore attempts to
    // enable one rather than letting a stale caller re-expose it.
    if (!isCoreModule(id)) return;
    const current = get().enabledModules;
    const next = current.includes(id) ? current.filter((m) => m !== id) : [...current, id];
    set({ enabledModules: next });
    persist(get());
  },

  isModuleEnabled(id) {
    return isCoreModule(id) && get().enabledModules.includes(id);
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
    persistCategories(get());
  },
  removeTaskCategory(id) {
    set({ customTaskCategories: get().customTaskCategories.filter((c) => c.id !== id) });
    persistCategories(get());
  },
  addHabitCategory(cat) {
    set({ customHabitCategories: [...get().customHabitCategories, cat] });
    persistCategories(get());
  },
  removeHabitCategory(id) {
    set({ customHabitCategories: get().customHabitCategories.filter((c) => c.id !== id) });
    persistCategories(get());
  },
  addRoutineType(cat) {
    set({ customRoutineTypes: [...get().customRoutineTypes, cat] });
    persistCategories(get());
  },
  removeRoutineType(id) {
    set({ customRoutineTypes: get().customRoutineTypes.filter((c) => c.id !== id) });
    persistCategories(get());
  },

  mergeRemoteCustomCategories(remote) {
    const s = get();
    const merged = {
      customTaskCategories: unionCategories(s.customTaskCategories, remote.task),
      customHabitCategories: unionCategories(s.customHabitCategories, remote.habit),
      customRoutineTypes: unionCategories(s.customRoutineTypes, remote.routine),
    };
    set(merged);
    // Local-only categories (created before this synced, or while offline) need
    // pushing back up; the union is a superset of remote, so comparing counts is
    // enough to tell whether the account copy is behind.
    const gainedRemotely =
      merged.customTaskCategories.length > remote.task.length ||
      merged.customHabitCategories.length > remote.habit.length ||
      merged.customRoutineTypes.length > remote.routine.length;
    if (gainedRemotely) persistCategories(get());
    else persist(get());
  },

  toggleDashboardSection(id) {
    const next = get().dashboardSections.map((s) =>
      s.id === id ? { ...s, enabled: !s.enabled } : s,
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

  moveDashboardSection(id, toIndex) {
    const sorted = [...get().dashboardSections].sort((a, b) => a.order - b.order);
    const fromIndex = sorted.findIndex((s) => s.id === id);
    if (fromIndex < 0 || toIndex < 0 || toIndex >= sorted.length || fromIndex === toIndex) return;
    const reordered = [...sorted];
    const [moved] = reordered.splice(fromIndex, 1);
    if (!moved) return;
    reordered.splice(toIndex, 0, moved);
    // Reassign order values 0..n to match the new arrangement.
    const next = get().dashboardSections.map((s) => {
      const newIdx = reordered.findIndex((r) => r.id === s.id);
      return newIdx >= 0 ? { ...s, order: newIdx } : s;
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
    graceFrom: s.graceFrom,
    graceUntil: s.graceUntil,
    gettingStartedSnoozedUntil: s.gettingStartedSnoozedUntil,
    reminders: s.reminders,
    feedback: s.feedback,
    enabledModules: s.enabledModules,
    moduleSchemaVersion: s.moduleSchemaVersion,
    dateTimePrefs: s.dateTimePrefs,
    customTaskCategories: s.customTaskCategories,
    customHabitCategories: s.customHabitCategories,
    customRoutineTypes: s.customRoutineTypes,
    dashboardSections: s.dashboardSections,
    taskPrefs: s.taskPrefs,
    savedTaskFilters: s.savedTaskFilters,
    routineDensity: s.routineDensity,
    plainLanguageSummaries: s.plainLanguageSummaries,
  });
}

/** Local persist plus a push of the categories to the account, so the other
 *  device's copy stops disagreeing with this one. */
function persistCategories(s: SettingsState) {
  persist(s);
  pushCustomCategories?.({
    task: s.customTaskCategories,
    habit: s.customHabitCategories,
    routine: s.customRoutineTypes,
  });
}
