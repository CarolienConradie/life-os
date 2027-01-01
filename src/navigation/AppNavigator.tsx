import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { ErrorBoundary } from '@/components/ErrorBoundary';
import { WebSidebar } from '@/components/WebSidebar';
import { motion } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useResponsive } from '@/hooks/useResponsive';

import { CommandPaletteHost } from './CommandPaletteHost';
import { lazyScreen } from './lazyScreen';
import { MainTabs } from './MainTabs';
import { isSheetRoute, SHEET_ROUTES, type SheetRoute } from './sheetRoutes';
import type { AppStackParamList } from './types';

const Stack = createNativeStackNavigator<AppStackParamList>();

// Every screen pushed over the tabs loads the first time it's opened. On the web
// that keeps them out of the bundle the first screen waits for; see lazyScreen.
const AnalyticsScreen = lazyScreen(() =>
  import('@/screens/AnalyticsScreen').then((m) => m.AnalyticsScreen),
);
const ConflictsScreen = lazyScreen(() =>
  import('@/screens/ConflictsScreen').then((m) => m.ConflictsScreen),
);
const HabitDetailScreen = lazyScreen(
  () => import('@/screens/HabitDetailScreen').then((m) => m.HabitDetailScreen),
  { overlay: true },
);
const HealthSettingsScreen = lazyScreen(() =>
  import('@/screens/HealthSettingsScreen').then((m) => m.HealthSettingsScreen),
);
const HistoryScreen = lazyScreen(() =>
  import('@/screens/HistoryScreen').then((m) => m.HistoryScreen),
);
const ListsScreen = lazyScreen(() => import('@/screens/ListsScreen').then((m) => m.ListsScreen));
const MorningMindsetScreen = lazyScreen(
  () => import('@/screens/MorningMindsetScreen').then((m) => m.MorningMindsetScreen),
  { overlay: true },
);
const NotificationSettingsScreen = lazyScreen(() =>
  import('@/screens/NotificationSettingsScreen').then((m) => m.NotificationSettingsScreen),
);
const ProfileScreen = lazyScreen(() =>
  import('@/screens/ProfileScreen').then((m) => m.ProfileScreen),
);
const QuickMoodScreen = lazyScreen(
  () => import('@/screens/QuickMoodScreen').then((m) => m.QuickMoodScreen),
  { overlay: true },
);
const ReflectionScreen = lazyScreen(
  () => import('@/screens/ReflectionScreen').then((m) => m.ReflectionScreen),
  { overlay: true },
);
const RoutineBuilderScreen = lazyScreen(
  () => import('@/screens/RoutineBuilderScreen').then((m) => m.RoutineBuilderScreen),
  { overlay: true },
);
const RoutineDetailScreen = lazyScreen(
  () => import('@/screens/RoutineDetailScreen').then((m) => m.RoutineDetailScreen),
  { overlay: true },
);
const RoutinePlayerScreen = lazyScreen(() =>
  import('@/screens/RoutinePlayerScreen').then((m) => m.RoutinePlayerScreen),
);
const SettingsScreen = lazyScreen(() =>
  import('@/screens/SettingsScreen').then((m) => m.SettingsScreen),
);
const ShowcaseScreen = lazyScreen(() =>
  import('@/screens/ShowcaseScreen').then((m) => m.ShowcaseScreen),
);
const StateCheckInScreen = lazyScreen(
  () => import('@/screens/StateCheckInScreen').then((m) => m.StateCheckInScreen),
  { overlay: true },
);
const TaskDetailScreen = lazyScreen(
  () => import('@/screens/TaskDetailScreen').then((m) => m.TaskDetailScreen),
  { overlay: true },
);
const TaskHistoryScreen = lazyScreen(() =>
  import('@/screens/TaskHistoryScreen').then((m) => m.TaskHistoryScreen),
);
const TaskListScreen = lazyScreen(() =>
  import('@/screens/TaskListScreen').then((m) => m.TaskListScreen),
);
const WeeklyReviewScreen = lazyScreen(() =>
  import('@/screens/WeeklyReviewScreen').then((m) => m.WeeklyReviewScreen),
);

const SHEET_SCREENS: Record<SheetRoute, React.ComponentType> = {
  TaskDetail: TaskDetailScreen,
  HabitDetail: HabitDetailScreen,
  RoutineDetail: RoutineDetailScreen,
  RoutineBuilder: RoutineBuilderScreen,
  StateCheckIn: StateCheckInScreen,
  QuickMood: QuickMoodScreen,
  MorningMindset: MorningMindsetScreen,
  Reflection: ReflectionScreen,
};

/** What the browser tab says while each is open. Without one it shows the route's code name. */
const SHEET_TITLES: Record<SheetRoute, string> = {
  TaskDetail: 'Task',
  HabitDetail: 'Habit',
  RoutineDetail: 'Routine',
  RoutineBuilder: 'Routine steps',
  StateCheckIn: 'Check-in',
  QuickMood: 'Mood check-in',
  MorningMindset: 'Morning mindset',
  Reflection: 'Evening reflection',
};

/** Wrap each screen with the persistent desktop layout (sidebar + palette) when the
 * viewport is wide. Rendered INSIDE the Stack.Navigator via `screenLayout` so
 * `useNavigation`/`useNavigationState` still work inside WebSidebar. */
function DesktopChrome({ children }: { children: React.ReactNode }) {
  const { isWide } = useResponsive();
  const wrapped = <ErrorBoundary scope="Screen">{children}</ErrorBoundary>;
  if (!isWide) return wrapped;
  return (
    <View style={styles.desktopLayout}>
      <WebSidebar />
      <View style={styles.mainContent}>{wrapped}</View>
      <CommandPaletteHost />
    </View>
  );
}

/**
 * Authenticated app stack: the tab bar, the places you go to from it, and what
 * opens on top of where you are (see `sheetRoutes.ts`).
 */
export function AppNavigator() {
  // Reduce Motion (and the e-ink preview, which implies it) cuts screens in
  // place rather than sliding them.
  const reduced = useReducedMotion();
  return (
    <Stack.Navigator
      // A tray brings no sidebar of its own: the one under it is still showing.
      screenLayout={({ children, route }) =>
        isSheetRoute(route.name) ? (
          <ErrorBoundary scope="Screen">{children}</ErrorBoundary>
        ) : (
          <DesktopChrome>{children}</DesktopChrome>
        )
      }
      screenOptions={{
        headerShown: false,
        animation: reduced ? 'none' : 'slide_from_right', // consistent push feel across iOS + Android
        gestureEnabled: true,
        animationDuration: motion.duration.screen,
      }}
    >
      <Stack.Screen name="Tabs" component={MainTabs} />
      <Stack.Screen name="Profile" component={ProfileScreen} />
      <Stack.Screen
        name="RoutinePlayer"
        component={RoutinePlayerScreen}
        options={{ title: 'Routine' }}
      />
      <Stack.Screen
        name="TaskHistory"
        component={TaskHistoryScreen}
        options={{ title: 'Task history' }}
      />
      <Stack.Screen
        name="WeeklyReview"
        component={WeeklyReviewScreen}
        options={{ title: 'Weekly review' }}
      />
      <Stack.Screen name="Lists" component={ListsScreen} />
      <Stack.Screen name="TaskList" component={TaskListScreen} options={{ title: 'List' }} />
      <Stack.Screen name="History" component={HistoryScreen} />
      <Stack.Screen name="Analytics" component={AnalyticsScreen} />
      <Stack.Screen
        name="Conflicts"
        component={ConflictsScreen}
        options={{ title: 'Overwritten edits' }}
      />
      {/* No animation of its own: the tray slides, the screen under it stays. */}
      <Stack.Group screenOptions={{ presentation: 'transparentModal', animation: 'none' }}>
        {SHEET_ROUTES.map((name) => (
          <Stack.Screen
            key={name}
            name={name}
            component={SHEET_SCREENS[name]}
            options={{ title: SHEET_TITLES[name] }}
          />
        ))}
      </Stack.Group>
      <Stack.Screen name="Settings" component={SettingsScreen} />
      <Stack.Screen
        name="NotificationSettings"
        component={NotificationSettingsScreen}
        options={{ title: 'Reminders' }}
      />
      <Stack.Screen
        name="HealthSettings"
        component={HealthSettingsScreen}
        options={{ title: 'Apple Health' }}
      />
      {/* Dev-only design system gallery. Never registered in production. */}
      {__DEV__ && <Stack.Screen name="Showcase" component={ShowcaseScreen} />}
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  desktopLayout: { flex: 1, flexDirection: 'row' },
  mainContent: { flex: 1 },
});
