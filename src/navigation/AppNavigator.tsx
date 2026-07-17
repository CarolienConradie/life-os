import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { ErrorBoundary } from '@/components/ErrorBoundary';
import { WebSidebar } from '@/components/WebSidebar';
import { motion } from '@/constants/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { AlignmentMapScreen } from '@/screens/AlignmentMapScreen';
import { CustomizeDashboardScreen } from '@/screens/CustomizeDashboardScreen';
import { CycleScreen } from '@/screens/CycleScreen';
import { DailyOverviewScreen } from '@/screens/DailyOverviewScreen';
import { GoalDetailScreen } from '@/screens/GoalDetailScreen';
import { GoalsScreen } from '@/screens/GoalsScreen';
import { HabitDetailScreen } from '@/screens/HabitDetailScreen';
import { MedicationScreen } from '@/screens/MedicationScreen';
import { MoreScreen } from '@/screens/MoreScreen';
import { MorningMindsetScreen } from '@/screens/MorningMindsetScreen';
import { NotificationSettingsScreen } from '@/screens/NotificationSettingsScreen';
import { ProfileScreen } from '@/screens/ProfileScreen';
import { QuickMoodScreen } from '@/screens/QuickMoodScreen';
import { ReflectionScreen } from '@/screens/ReflectionScreen';
import { RoutineBuilderScreen } from '@/screens/RoutineBuilderScreen';
import { RoutinePlayerScreen } from '@/screens/RoutinePlayerScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { ShoppingScreen } from '@/screens/ShoppingScreen';
import { ShowcaseScreen } from '@/screens/ShowcaseScreen';
import { TaskHistoryScreen } from '@/screens/TaskHistoryScreen';
import { ValuesScreen } from '@/screens/ValuesScreen';
import { WeeklyReviewScreen } from '@/screens/WeeklyReviewScreen';
import { WellnessScreen } from '@/screens/WellnessScreen';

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
  return (
    <Stack.Navigator
      screenLayout={({ children }) => <DesktopChrome>{children}</DesktopChrome>}
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right', // consistent push feel across iOS + Android
        gestureEnabled: true,
        animationDuration: motion.duration.screen,
      }}
    >
      <Stack.Screen name="Tabs" component={MainTabs} />
      <Stack.Screen name="Profile" component={ProfileScreen} />
      <Stack.Screen name="Values" component={ValuesScreen} />
      <Stack.Screen name="Goals" component={GoalsScreen} />
      <Stack.Screen name="GoalDetail" component={GoalDetailScreen} />
      <Stack.Screen name="AlignmentMap" component={AlignmentMapScreen} />
      <Stack.Screen name="Cycle" component={CycleScreen} />
      <Stack.Screen name="HabitDetail" component={HabitDetailScreen} />
      <Stack.Screen name="RoutinePlayer" component={RoutinePlayerScreen} />
      <Stack.Screen name="WeeklyReview" component={WeeklyReviewScreen} />
      <Stack.Group screenOptions={{ presentation: 'modal' }}>
        <Stack.Screen name="RoutineBuilder" component={RoutineBuilderScreen} />
        <Stack.Screen name="Wellness" component={WellnessScreen} />
        <Stack.Screen name="MorningMindset" component={MorningMindsetScreen} />
        <Stack.Screen name="Reflection" component={ReflectionScreen} />
        <Stack.Screen name="QuickMood" component={QuickMoodScreen} />
        <Stack.Screen name="DailyOverview" component={DailyOverviewScreen} />
      </Stack.Group>
      <Stack.Screen name="Settings" component={SettingsScreen} />
      <Stack.Screen name="NotificationSettings" component={NotificationSettingsScreen} />
      <Stack.Screen name="CustomizeDashboard" component={CustomizeDashboardScreen} />
      <Stack.Screen name="Shopping" component={ShoppingScreen} />
      <Stack.Screen name="TaskHistory" component={TaskHistoryScreen} />
      <Stack.Screen name="Medication" component={MedicationScreen} />
      <Stack.Screen name="More" component={MoreScreen} />
      {/* Dev-only design system gallery. Never registered in production. */}
      {__DEV__ && <Stack.Screen name="Showcase" component={ShowcaseScreen} />}
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  desktopLayout: { flex: 1, flexDirection: 'row' },
  mainContent: { flex: 1 },
});
