import type { NavigatorScreenParams } from '@react-navigation/native';

import type { StateSlot } from '@/types';

/**
 * Navigation contract for the whole app. Three top-level zones — auth,
 * onboarding, and the main app — are swapped by `RootNavigator` based on auth
 * state, so each param list stays small and focused.
 */

export type AuthStackParamList = {
  Welcome: undefined;
  Auth: { mode?: 'signIn' | 'signUp' } | undefined;
};

export type OnboardingStackParamList = {
  Onboarding: undefined;
};

/**
 * The five daily destinations. Anything reached from a screen rather than lived
 * in — profile, settings, detail views — belongs on `AppStackParamList`, not
 * here.
 *
 * History used to sit here as a sixth tab. It is retrospective — you open it
 * deliberately, not in the course of a day — so it was taking primary space on
 * the strength of being a noun rather than a habit, and crowding five labels
 * that are used daily. It now lives on the stack, reached from Profile (and
 * from the sidebar on desktop, where there is vertical room for it).
 *
 * Five is also the practical ceiling for a bottom bar before labels crowd and
 * targets narrow.
 *
 * Note there are deliberately no route names shared with `AppStackParamList`.
 * A duplicated name (this list previously repeated `Goals`, `Shopping` and
 * `Medication`) makes `navigate('X')` resolve to whichever navigator is nearest
 * at runtime, while the screen's `NativeStackNavigationProp<AppStackParamList>`
 * cast claims it pushed the stack screen. TypeScript cannot catch that, so keep
 * the two lists disjoint.
 */
export type MainTabParamList = {
  Dashboard: undefined;
  /** Time-block day view. Optional ISO date to open a specific day (default today). */
  Timeline: { date?: string } | undefined;
  Tasks: undefined;
  Habits: undefined;
  Routines: undefined;
};

/**
 * Routes registered for the six core experiences (Habits, Routines, Tasks,
 * Mood, Morning Review, Evening Reflection) plus the account surfaces.
 *
 * Non-core features keep their screens, stores and services in the repo — they
 * still typecheck and their tests still run — but their routes are not
 * registered, so nothing can navigate to them. Reviving one means restoring its
 * entry here and flipping `core: true` in `ALL_MODULES`. See `docs/AUDIT.md`.
 */
export type AppStackParamList = {
  Tabs: NavigatorScreenParams<MainTabParamList>;
  Profile: undefined;
  HabitDetail: { habitId: string };
  /** A routine's page: its plan, its last four weeks and its last runs. */
  RoutineDetail: { routineId: string };
  /** `duplicateOf`: a new routine, filled in from that one. */
  RoutineBuilder: { routineId?: string; duplicateOf?: string } | undefined;
  RoutinePlayer: {
    routineId: string;
    /** Focus mode is open. A param rather than screen state, so it survives
     *  the screen re-mounting — crossing the desktop breakpoint does that. */
    focus?: boolean;
  };
  /** Optional ISO date so a missed ritual can be caught up within the
   *  catch-up window (see `CATCH_UP_DAYS`). Defaults to today. */
  /** The 30-second state check-in, on its own — see `StateCheckInScreen` for
   *  why it is not a step inside the rituals any more. All three prompted
   *  moments come here; `slot` is the only thing that differs. */
  StateCheckIn: { slot: StateSlot; date?: string };
  MorningMindset: { date?: string } | undefined;
  Reflection: { date?: string } | undefined;
  Settings: undefined;
  NotificationSettings: undefined;
  QuickMood: undefined;
  /** `date`: the repeat's occurrence it was opened from, for Skip and Edit. */
  TaskDetail: {
    taskId: string;
    date?: string;
    /** Opened from its reminder: the page offers to remind again (0068). */
    fromReminder?: boolean;
  };
  TaskHistory: undefined;
  /** The guided weekly review of tasks. */
  WeeklyReview: undefined;
  /** Every task list (item 12), and one list's page. */
  Lists: undefined;
  TaskList: { listId: string };
  /** Retrospective stats. Opened deliberately, so not a tab — see above. */
  History: undefined;
  /** What the log adds up to, plus the baseline audit that qualifies it.
   *  Deliberately outside the daily loop. */
  Analytics: undefined;
  /** Edits that last-write-wins discarded, and the chance to restore them.
   *  Off the daily loop: a conflict is already resolved by the time it is
   *  recorded, so it is something to review, not something to be interrupted by. */
  Conflicts: undefined;
  /** Dev-only design-system gallery. Registered only when `__DEV__` is true. */
  Showcase: undefined;
};

export type RootStackParamList = {
  Splash: undefined;
  AuthFlow: NavigatorScreenParams<AuthStackParamList>;
  OnboardingFlow: NavigatorScreenParams<OnboardingStackParamList>;
  App: NavigatorScreenParams<AppStackParamList>;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
