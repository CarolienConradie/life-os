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
const HabitDetailScreen = lazyScreen(() =>
  import('@/screens/HabitDetailScreen').then((m) => m.HabitDetailScreen),
);
const HistoryScreen = lazyScreen(() =>
  import('@/screens/HistoryScreen').then((m) => m.HistoryScreen),
);
const ListsScreen = lazyScreen(() => import('@/screens/ListsScreen').then((m) => m.ListsScreen));
const MorningMindsetScreen = lazyScreen(() =>
  import('@/screens/MorningMindsetScreen').then((m) => m.MorningMindsetScreen),
);
const NotificationSettingsScreen = lazyScreen(() =>
  import('@/screens/NotificationSettingsScreen').then((m) => m.NotificationSettingsScreen),
);
const ProfileScreen = lazyScreen(() =>
  import('@/screens/ProfileScreen').then((m) => m.ProfileScreen),
);
const QuickMoodScreen = lazyScreen(() =>
  import('@/screens/QuickMoodScreen').then((m) => m.QuickMoodScreen),
);
const ReflectionScreen = lazyScreen(() =>
  import('@/screens/ReflectionScreen').then((m) => m.ReflectionScreen),
);
const RoutineBuilderScreen = lazyScreen(() =>
  import('@/screens/RoutineBuilderScreen').then((m) => m.RoutineBuilderScreen),
);
const RoutineDetailScreen = lazyScreen(() =>
  import('@/screens/RoutineDetailScreen').then((m) => m.RoutineDetailScreen),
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
const StateCheckInScreen = lazyScreen(() =>
  import('@/screens/StateCheckInScreen').then((m) => m.StateCheckInScreen),
);
const TaskDetailScreen = lazyScreen(() =>
  import('@/screens/TaskDetailScreen').then((m) => m.TaskDetailScreen),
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

/**
 * Authenticated app stack: the tab bar plus the focused, single-task flows
 * (wellness check-in, reflection, settings) presented over it. The first two
 * are modal sheets — they're moments, not destinations.
 */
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

export function AppNavigator() {
  // Reduce Motion (and the e-ink preview, which implies it) cuts screens in
  // place rather than sliding them.
  const reduced = useReducedMotion();
  return (
    <Stack.Navigator
      screenLayout={({ children }) => <DesktopChrome>{children}</DesktopChrome>}
      screenOptions={{
        headerShown: false,
        animation: reduced ? 'none' : 'slide_from_right', // consistent push feel across iOS + Android
        gestureEnabled: true,
        animationDuration: motion.duration.screen,
      }}
    >
      <Stack.Screen name="Tabs" component={MainTabs} />
      <Stack.Screen name="Profile" component={ProfileScreen} />
      <Stack.Screen name="HabitDetail" component={HabitDetailScreen} />
      <Stack.Screen name="TaskDetail" component={TaskDetailScreen} />
      <Stack.Screen name="RoutinePlayer" component={RoutinePlayerScreen} />
      <Stack.Screen name="RoutineDetail" component={RoutineDetailScreen} />
      <Stack.Screen name="TaskHistory" component={TaskHistoryScreen} />
      <Stack.Screen name="WeeklyReview" component={WeeklyReviewScreen} />
      <Stack.Screen name="Lists" component={ListsScreen} />
      <Stack.Screen name="TaskList" component={TaskListScreen} />
      <Stack.Screen name="History" component={HistoryScreen} />
      <Stack.Screen name="Analytics" component={AnalyticsScreen} />
      <Stack.Screen name="Conflicts" component={ConflictsScreen} />
      <Stack.Group screenOptions={{ presentation: 'modal' }}>
        <Stack.Screen name="RoutineBuilder" component={RoutineBuilderScreen} />
        <Stack.Screen name="StateCheckIn" component={StateCheckInScreen} />
        <Stack.Screen name="MorningMindset" component={MorningMindsetScreen} />
        <Stack.Screen name="Reflection" component={ReflectionScreen} />
        <Stack.Screen name="QuickMood" component={QuickMoodScreen} />
      </Stack.Group>
      <Stack.Screen name="Settings" component={SettingsScreen} />
      <Stack.Screen name="NotificationSettings" component={NotificationSettingsScreen} />
      {/* Dev-only design system gallery. Never registered in production. */}
      {__DEV__ && <Stack.Screen name="Showcase" component={ShowcaseScreen} />}
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  desktopLayout: { flex: 1, flexDirection: 'row' },
  mainContent: { flex: 1 },
});
