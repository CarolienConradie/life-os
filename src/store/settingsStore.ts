import { create } from 'zustand';

import { DEFAULT_REMINDER_PREFS, type ReminderPrefs } from '@/constants/reminders';
import type { TaskSortKey } from '@/constants/tasks';
import { TASK_CATEGORIES } from '@/constants/tasks';
import type { ThemeMode } from '@/constants/theme';
import { cache, StorageKeys } from '@/services/storage';
import type { CustomCategories, CustomCategory } from '@/types';
import { todayISO } from '@/utils/date';
import { takeEinkFromUrl } from '@/utils/einkPreview';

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

/** Pushes reminder preferences to the account, as the categories are pushed. */
type ReminderPrefsPusher = (prefs: ReminderPrefs) => void;
let pushReminderPrefs: ReminderPrefsPusher | null = null;

export function registerReminderPrefsSync(push: ReminderPrefsPusher) {
  pushReminderPrefs = push;
}

/** Pushes the saved task views to the account (0070), as reminder prefs are. */
type TaskViewsPusher = (taskViews: { views: SavedTaskFilter[]; updatedAt: string }) => void;
let pushTaskViews: TaskViewsPusher | null = null;

export function registerTaskViewsSync(push: TaskViewsPusher) {
  pushTaskViews = push;
}

/**
 * The settings as they were when the demo began, or null outside it.
 *
 * The demo changes settings in memory only: a list renamed or a category
 * added there used to stay in the device's cache, and the category merge at
 * the next real sign-in pushed it to that account. While this is set nothing
 * reaches the cache or an account, and `leaveDemo` puts these back.
 */
let demoSnapshot: EverySetting | null = null;

/** Sends a change to the account — never from the demo, which has none. */
function pushToAccount<T>(push: ((value: T) => void) | null, value: T) {
  if (!demoSnapshot) push?.(value);
}

/** A saved view as the account holds it, kept only when whole. */
function isSavedTaskFilter(
  v: Record<string, unknown>,
): v is SavedTaskFilter & Record<string, unknown> {
  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.view === 'string' &&
    typeof v.sort === 'string' &&
    typeof v.category === 'string' &&
    (v.tag === undefined || typeof v.tag === 'string')
  );
}

/** The task lists with one changed: its entry patched, or — for a built-in
 *  not changed before — an entry made for it from its defaults. */
function withListChange(
  custom: CustomCategory[],
  id: string,
  patch: Partial<CustomCategory>,
): CustomCategory[] {
  if (custom.some((c) => c.id === id)) {
    return custom.map((c) => (c.id === id ? { ...c, ...patch } : c));
  }
  const builtIn = TASK_CATEGORIES.find((c) => c.id === id);
  if (!builtIn) return custom;
  return [
    ...custom,
    { id, label: builtIn.label, icon: builtIn.icon, color: builtIn.color, ...patch },
  ];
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

export type AppModule = 'tasks' | 'habits' | 'routines' | 'morning' | 'evening';

/**
 * The module registry.
 *
 * LifeOS revolves around six experiences — Habits, Routines, Tasks, Mood,
 * Morning Review and Evening Reflection — and Mood is unconditional (it has no
 * flag), so the five modules below are the whole surface area.
 *
 * This list used to carry six more (Goals, Wellness, Cycle, Shopping,
 * Medication, Insights) marked `core: false`, along with their screens, stores
 * and services. They were unreachable by construction and stayed in the repo as
 * a revival path; they have now been removed outright. Reviving one means
 * recovering it from git history rather than flipping a flag — which is the
 * honest cost, and it stops the codebase carrying a second product's worth of
 * code that nothing runs.
 */
export const ALL_MODULES: {
  id: AppModule;
  label: string;
  icon: string;
  defaultOn: boolean;
}[] = [
  { id: 'tasks', label: 'Tasks', icon: 'checkmark-circle-outline', defaultOn: true },
  { id: 'habits', label: 'Habits', icon: 'repeat-outline', defaultOn: true },
  { id: 'routines', label: 'Routines', icon: 'time-outline', defaultOn: true },
  { id: 'morning', label: 'Morning mindset', icon: 'partly-sunny-outline', defaultOn: true },
  { id: 'evening', label: 'Evening reflection', icon: 'moon-outline', defaultOn: true },
];

/** Every module id that exists. `AppModule` is now exactly the shipped set, so
 *  this is the whole registry rather than a filtered slice of it. */
const KNOWN_MODULES = new Set<string>(ALL_MODULES.map((m) => m.id));

/** The modules a user may toggle in Settings. */

/**
 * Drops any id that is no longer a module. Applied on hydrate and on every
 * toggle, so a preference stored by an older build — which could name Goals,
 * Cycle, Wellness, Shopping, Medication or Insights — cannot resurrect a
 * feature whose code is gone. Takes `string[]` because that is what a stale
 * cache actually holds; the type says otherwise and the cache does not care.
 */
function coreOnly(modules: string[]): AppModule[] {
  return modules.filter((m): m is AppModule => KNOWN_MODULES.has(m));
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
  'hero' | 'morning' | 'checkin' | 'evening' | 'routine' | 'tasks' | 'habits';

export interface DashboardSectionPref {
  id: DashboardSectionId;
  enabled: boolean;
  order: number;
}

/**
 * Sections that still exist. A preference stored by an older build can name
 * `suggestions`, `cycle` or `goals` — all removed with their features — so the
 * effective list is filtered against this rather than trusted. Takes a `string`
 * for the same reason `coreOnly` does: a stale cache holds whatever it held.
 */
const KNOWN_SECTIONS = new Set<string>([
  'hero',
  'morning',
  'checkin',
  'evening',
  'routine',
  'tasks',
  'habits',
]);

export function isCoreSection(id: string): boolean {
  return KNOWN_SECTIONS.has(id);
}

// 'hero' renders the compact 3-pill stat row (formerly a 92-point progress
// ring). Existing users' stored preferences are preserved by hydrate(); this
// only affects new sign-ups and users who tap "reset dashboard".
export const DEFAULT_DASHBOARD_SECTIONS: DashboardSectionPref[] = [
  { id: 'hero', enabled: true, order: 1 },
  { id: 'morning', enabled: true, order: 2 },
  { id: 'checkin', enabled: true, order: 3 },
  { id: 'evening', enabled: true, order: 4 },
  { id: 'routine', enabled: true, order: 5 },
  { id: 'tasks', enabled: true, order: 6 },
  { id: 'habits', enabled: true, order: 8 },
];

interface Settings {
  themeMode: ThemeMode;
  /**
   * Shows the app as it would look on a 7.8-inch black-and-white e-ink planner:
   * greyscale, no shadows, no motion, larger type. A design preview for the
   * device, so it stays on this device — the cache only, never the profile.
   * `?eink=1` / `?eink=0` in the address bar flips it too.
   */
  einkPreview: boolean;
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
  customTaskCategories: CustomCategory[];
  customHabitCategories: CustomCategory[];
  customRoutineTypes: CustomCategory[];
  dashboardSections: DashboardSectionPref[];
  taskPrefs: TaskPrefs;
  savedTaskFilters: SavedTaskFilter[];
  /** When the saved views were last changed here — the newer copy, this or the
   *  account's, wins at sign-in (0070). */
  savedTaskFiltersUpdatedAt?: string;
  routineDensity: RoutineDensity;
  /** The routine player ticks a timed step when its time is up and moves on —
   *  only while the player is on screen. Off by default; this device only. */
  routineAutoAdvance: boolean;
  /** Routine id → the day its rough-day offer was answered (an option taken,
   *  Keep going, or the run carried on past it). The offer shows once a run;
   *  this device only, and only today's are kept. */
  routineOfferAnsweredOn: Record<string, string>;
  /** Spoken step names in focus mode, this device only: each step's name and
   *  length as it comes up, and "Five minutes left" if wanted. Off by default. */
  routineSpeech: { steps: boolean; fiveMinutes: boolean };
  /**
   * Whether Analytics may send its *already-computed, already-gated* sentences
   * to the `phrase-findings` function for a plain-language summary.
   *
   * Off by default, and deliberately opt-in rather than opt-out: it is the only
   * feature in the app that sends anything to a third party, and a default-on
   * switch would make that decision on the user's behalf. What leaves is the
   * finished sentences, figures included, with anything the user wrote (routine
   * names, step titles) left out — no records, no dates, no raw data. Even so,
   * "some text goes to Google" is a choice to be asked about, not assumed.
   */
  plainLanguageSummaries: boolean;
  /**
   * Whether this device records how the app is used — which screens and for
   * how long, and a few named taps — to the account's own `ui_events` (0071).
   * Never content. On by default; off stops it here at once. This device only.
   */
  usageLogging: boolean;
  /**
   * The account these settings were last signed into with (`claimFor`). A
   * sign-out this tab never ran — another tab's, or a session the server
   * ended — leaves that account's settings here, and the next sign-in's
   * merges would carry them to whoever it is.
   */
  accountId?: string;
}

/**
 * Every setting, the optional ones included. Mapped over an alias rather than
 * `keyof Settings` itself so the optional ones become required here: a
 * setting left out of `settingsOf` would be neither saved nor put back after
 * the demo, and this way it fails to compile instead.
 */
type SettingKey = keyof Settings;
type EverySetting = { [K in SettingKey]: Settings[K] };

interface SettingsState extends Settings {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  set: (patch: Partial<Omit<Settings, 'reminders' | 'feedback' | 'dateTimePrefs'>>) => void;
  setReminders: (patch: Partial<ReminderPrefs>) => void;
  setFeedback: (patch: Partial<FeedbackPrefs>) => void;
  setDateTimePrefs: (patch: Partial<DateTimePrefs>) => void;
  setTaskPrefs: (patch: Partial<TaskPrefs>) => void;
  setRoutineDensity: (density: RoutineDensity) => void;
  setRoutineAutoAdvance: (on: boolean) => void;
  answerRoutineOffer: (routineId: string, date?: string) => void;
  setRoutineSpeech: (patch: Partial<SettingsState['routineSpeech']>) => void;
  addSavedTaskFilter: (filter: SavedTaskFilter) => void;
  removeSavedTaskFilter: (id: string) => void;
  /** Fold in the account's saved views at sign-in, the newer copy winning (0070). */
  mergeRemoteTaskViews: (
    remote: { views: Record<string, unknown>[]; updatedAt: string } | null | undefined,
  ) => void;
  toggleModule: (id: AppModule) => void;
  isModuleEnabled: (id: AppModule) => boolean;
  markWeeklyReviewed: () => void;
  /** Today stops offering the weekly review until after `until` (a day). */
  putOffWeeklyReview: (until: string) => void;
  markQuarterlyReviewed: () => void;
  addTaskCategory: (cat: CustomCategory) => void;
  /** Change a task list (item 12) — a built-in too, kept as an entry with its
   *  own id: its name, colour, sections, order, or archived. */
  updateTaskList: (
    id: string,
    patch: Partial<Pick<CustomCategory, 'label' | 'color' | 'icon' | 'archived' | 'sections'>>,
  ) => void;
  /** Put the task lists in this order. */
  reorderTaskLists: (orderedIds: string[]) => void;
  removeTaskCategory: (id: string) => void;
  addHabitCategory: (cat: CustomCategory) => void;
  removeHabitCategory: (id: string) => void;
  addRoutineType: (cat: CustomCategory) => void;
  removeRoutineType: (id: string) => void;
  /** Fold the categories stored on the account into the local set. Called when a
   *  profile arrives so categories created on another device resolve here. */
  mergeRemoteCustomCategories: (remote: CustomCategories) => void;
  /** At sign-in: the newer of this device's reminder preferences and the
   *  account's wins; a newer local copy is pushed up. */
  mergeRemoteReminderPrefs: (remote: Record<string, unknown> | null | undefined) => void;
  toggleDashboardSection: (id: DashboardSectionId) => void;
  reorderDashboardSection: (id: DashboardSectionId, direction: 'up' | 'down') => void;
  /** Move a section to a specific position in the enabled + disabled ordering. */
  moveDashboardSection: (id: DashboardSectionId, toIndex: number) => void;
  resetDashboard: () => void;
  /** Into the demo (activateDemo): from here settings change in memory only,
   *  and what they are now is kept for `leaveDemo`. */
  enterDemo: () => void;
  /** Out of the demo: settings back to what they were when it began. */
  leaveDemo: () => void;
  /** Signed out of an account: every setting back to its default, in memory
   *  only — sign-out has just emptied the cache. */
  clearForSignOut: () => void;
  /** An account signing in, before its merges: another account's settings go
   *  back to the defaults first; its own, or none's, are kept. */
  claimFor: (accountId: string) => void;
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
  einkPreview: false,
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
  customTaskCategories: [],
  customHabitCategories: [],
  customRoutineTypes: [],
  dashboardSections: DEFAULT_DASHBOARD_SECTIONS.filter((s) => isCoreSection(s.id)),
  taskPrefs: DEFAULT_TASK_PREFS,
  plainLanguageSummaries: false,
  usageLogging: true,
  savedTaskFilters: [],
  routineDensity: DEFAULT_ROUTINE_DENSITY,
  routineAutoAdvance: false,
  routineOfferAnsweredOn: {},
  routineSpeech: { steps: false, fiveMinutes: false },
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

    const einkFromUrl = takeEinkFromUrl();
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
      routineAutoAdvance: stored?.routineAutoAdvance ?? false,
      routineOfferAnsweredOn: stored?.routineOfferAnsweredOn ?? {},
      routineSpeech: { steps: false, fiveMinutes: false, ...(stored?.routineSpeech ?? {}) },
      einkPreview: einkFromUrl ?? stored?.einkPreview ?? false,
      dashboardSections: mergedSections,
      hydrated: true,
    } as SettingsState;
    set(next);
    // Persist the migration so it only runs once per schema bump, and a switch
    // from the address bar so it holds like the toggle does.
    if (storedVersion < CURRENT_MODULE_SCHEMA_VERSION || einkFromUrl !== undefined) persist(get());
  },

  set(patch) {
    set(patch);
    persist(get());
  },

  setReminders(patch) {
    set({ reminders: { ...get().reminders, ...patch, updatedAt: new Date().toISOString() } });
    persist(get());
    pushToAccount(pushReminderPrefs, get().reminders);
  },

  mergeRemoteReminderPrefs(remote) {
    const local = get().reminders;
    const remoteAt = typeof remote?.updatedAt === 'string' ? remote.updatedAt : null;
    if (remote && remoteAt && (!local.updatedAt || remoteAt > local.updatedAt)) {
      // The account's copy is newer: take it, over the defaults.
      set({ reminders: { ...DEFAULT_REMINDER_PREFS, ...(remote as Partial<ReminderPrefs>) } });
      persist(get());
    } else if (local.updatedAt && local.updatedAt !== remoteAt) {
      // This device changed them since: the account catches up.
      pushToAccount(pushReminderPrefs, local);
    }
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

  setRoutineAutoAdvance(on) {
    set({ routineAutoAdvance: on });
    persist(get());
  },

  setRoutineSpeech(patch) {
    set({ routineSpeech: { ...get().routineSpeech, ...patch } });
    persist(get());
  },

  answerRoutineOffer(routineId, date = todayISO()) {
    if (get().routineOfferAnsweredOn[routineId] === date) return;
    // Only the day being answered is worth keeping; older days drop off here.
    const kept = Object.fromEntries(
      Object.entries(get().routineOfferAnsweredOn).filter(([, d]) => d === date),
    );
    set({ routineOfferAnsweredOn: { ...kept, [routineId]: date } });
    persist(get());
  },

  addSavedTaskFilter(filter) {
    set({
      savedTaskFilters: [...get().savedTaskFilters, filter],
      savedTaskFiltersUpdatedAt: new Date().toISOString(),
    });
    persistTaskViews(get());
  },
  removeSavedTaskFilter(id) {
    set({
      savedTaskFilters: get().savedTaskFilters.filter((f) => f.id !== id),
      savedTaskFiltersUpdatedAt: new Date().toISOString(),
    });
    persistTaskViews(get());
  },

  mergeRemoteTaskViews(remote) {
    const s = get();
    const localAt = s.savedTaskFiltersUpdatedAt;
    const remoteViews = remote?.views.filter(isSavedTaskFilter) ?? [];
    if (!localAt) {
      // This device's views never went up (saved before 0070, or none): the
      // account's and these together, and the account gets any it lacked.
      const extra = s.savedTaskFilters.filter((f) => !remoteViews.some((r) => r.id === f.id));
      if (extra.length === 0) {
        if (remote) {
          set({ savedTaskFilters: remoteViews, savedTaskFiltersUpdatedAt: remote.updatedAt });
          persist(get());
        }
        return;
      }
      set({
        savedTaskFilters: [...remoteViews, ...extra],
        savedTaskFiltersUpdatedAt: new Date().toISOString(),
      });
      persistTaskViews(get());
    } else if (remote && remote.updatedAt > localAt) {
      // The account's copy is newer: take it.
      set({ savedTaskFilters: remoteViews, savedTaskFiltersUpdatedAt: remote.updatedAt });
      persist(get());
    } else if (localAt !== remote?.updatedAt) {
      // This device changed them since: the account catches up.
      pushToAccount(pushTaskViews, { views: s.savedTaskFilters, updatedAt: localAt });
    }
  },

  toggleModule(id) {
    // An id that is no longer a module cannot be enabled; ignore it rather than
    // letting a stale caller put it back into the stored preference.
    if (!KNOWN_MODULES.has(id)) return;
    const current = get().enabledModules;
    const next = current.includes(id) ? current.filter((m) => m !== id) : [...current, id];
    set({ enabledModules: next });
    persist(get());
  },

  isModuleEnabled(id) {
    return KNOWN_MODULES.has(id) && get().enabledModules.includes(id);
  },

  markWeeklyReviewed() {
    set({ lastWeeklyReviewAt: todayISO() });
    persist(get());
  },

  putOffWeeklyReview(until) {
    set({ reviewSnoozedUntil: until });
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
  updateTaskList(id, patch) {
    set({ customTaskCategories: withListChange(get().customTaskCategories, id, patch) });
    persistCategories(get());
  },
  reorderTaskLists(orderedIds) {
    let next = get().customTaskCategories;
    orderedIds.forEach((id, order) => {
      next = withListChange(next, id, { order });
    });
    set({ customTaskCategories: next });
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

  enterDemo() {
    // Already in it (a second tap on "See it with sample data"): the demo's own changes
    // are not what to go back to.
    if (!demoSnapshot) demoSnapshot = settingsOf(get());
  },

  leaveDemo() {
    if (!demoSnapshot) return;
    const before = demoSnapshot;
    demoSnapshot = null;
    // Memory only: the cache was never written while the demo ran.
    set(before);
  },

  clearForSignOut() {
    // Kept in memory, the account's lists, views and reminder prefs reached the
    // next account's profile at its sign-in, and the next write put them back
    // in the cache. Every setting, the optional ones too: the saved views' date
    // left behind would still be pushed. Theme and e-ink preview go as well —
    // after sign-out a reload, with the cache gone, shows the defaults anyway.
    demoSnapshot = null;
    set(settingsOf(DEFAULTS));
  },

  claimFor(accountId) {
    const owner = get().accountId;
    if (owner === accountId) return;
    // Its own stay, so a change whose push was dropped still goes up at this
    // sign-in. None's — this device's from before this was recorded, or since
    // a sign-out here cleared them — are taken over, as before.
    if (owner) set(settingsOf(DEFAULTS));
    set({ accountId });
    persist(get());
  },
}));

function persist(s: SettingsState) {
  if (demoSnapshot) return;
  void cache.set(StorageKeys.settings, settingsOf(s));
}

function settingsOf(s: Settings): EverySetting {
  return {
    themeMode: s.themeMode,
    einkPreview: s.einkPreview,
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
    savedTaskFiltersUpdatedAt: s.savedTaskFiltersUpdatedAt,
    routineDensity: s.routineDensity,
    routineAutoAdvance: s.routineAutoAdvance,
    routineOfferAnsweredOn: s.routineOfferAnsweredOn,
    routineSpeech: s.routineSpeech,
    plainLanguageSummaries: s.plainLanguageSummaries,
    usageLogging: s.usageLogging,
    accountId: s.accountId,
  };
}

/** Local persist plus a push of the saved views to the account. */
function persistTaskViews(s: SettingsState) {
  persist(s);
  if (s.savedTaskFiltersUpdatedAt) {
    pushToAccount(pushTaskViews, {
      views: s.savedTaskFilters,
      updatedAt: s.savedTaskFiltersUpdatedAt,
    });
  }
}

/** Local persist plus a push of the categories to the account, so the other
 *  device's copy stops disagreeing with this one. */
function persistCategories(s: SettingsState) {
  persist(s);
  pushToAccount(pushCustomCategories, {
    task: s.customTaskCategories,
    habit: s.customHabitCategories,
    routine: s.customRoutineTypes,
  });
}
