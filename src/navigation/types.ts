import type { NavigatorScreenParams } from '@react-navigation/native';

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

export type MainTabParamList = {
  Dashboard: undefined;
  Tasks: undefined;
  Habits: undefined;
  Routines: undefined;
  Shopping: undefined;
  Medication: undefined;
  Goals: undefined;
  Analytics: undefined;
  MoreTab: undefined;
};

export type AppStackParamList = {
  Tabs: NavigatorScreenParams<MainTabParamList>;
  Profile: undefined;
  Values: undefined;
  Goals: undefined;
  GoalDetail: { goalId: string };
  AlignmentMap: undefined;
  Cycle: undefined;
  HabitDetail: { habitId: string };
  RoutineBuilder: { routineId?: string } | undefined;
  RoutinePlayer: { routineId: string };
  Wellness: undefined;
  MorningMindset: undefined;
  Reflection: undefined;
  WeeklyReview: undefined;
  Settings: undefined;
  NotificationSettings: undefined;
  CustomizeDashboard: undefined;
  QuickMood: undefined;
  DailyOverview: { date: string };
  Shopping: undefined;
  TaskHistory: undefined;
  Medication: undefined;
  More: undefined;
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
