import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { ErrorBoundary } from '@/components/ErrorBoundary';
import { WebSidebar } from '@/components/WebSidebar';
import { motion } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useResponsive } from '@/hooks/useResponsive';
import { AnalyticsScreen } from '@/screens/AnalyticsScreen';
import { ConflictsScreen } from '@/screens/ConflictsScreen';
import { HabitDetailScreen } from '@/screens/HabitDetailScreen';
import { HistoryScreen } from '@/screens/HistoryScreen';
import { ListsScreen } from '@/screens/ListsScreen';
import { MorningMindsetScreen } from '@/screens/MorningMindsetScreen';
import { NotificationSettingsScreen } from '@/screens/NotificationSettingsScreen';
import { ProfileScreen } from '@/screens/ProfileScreen';
import { QuickMoodScreen } from '@/screens/QuickMoodScreen';
import { ReflectionScreen } from '@/screens/ReflectionScreen';
import { RoutineBuilderScreen } from '@/screens/RoutineBuilderScreen';
import { RoutineDetailScreen } from '@/screens/RoutineDetailScreen';
import { RoutinePlayerScreen } from '@/screens/RoutinePlayerScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { ShowcaseScreen } from '@/screens/ShowcaseScreen';
import { StateCheckInScreen } from '@/screens/StateCheckInScreen';
import { TaskDetailScreen } from '@/screens/TaskDetailScreen';
import { TaskHistoryScreen } from '@/screens/TaskHistoryScreen';
import { TaskListScreen } from '@/screens/TaskListScreen';
import { WeeklyReviewScreen } from '@/screens/WeeklyReviewScreen';

import { CommandPaletteHost } from './CommandPaletteHost';
import { MainTabs } from './MainTabs';
import type { AppStackParamList } from './types';

const Stack = createNativeStackNavigator<AppStackParamList>();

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
