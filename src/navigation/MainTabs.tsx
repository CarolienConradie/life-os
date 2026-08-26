import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import React from 'react';
import { PixelRatio } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from '@/constants/theme';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';
import { DashboardScreen } from '@/screens/DashboardScreen';
import { HabitsScreen } from '@/screens/HabitsScreen';
import { HistoryScreen } from '@/screens/HistoryScreen';
import { RoutinesScreen } from '@/screens/RoutinesScreen';
import { TasksScreen } from '@/screens/TasksScreen';
import { TimelineScreen } from '@/screens/TimelineScreen';
import { selectDueOrOverdue, useTasksStore } from '@/store/tasksStore';

import type { MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();

const ICONS: Record<keyof MainTabParamList, keyof typeof Ionicons.glyphMap> = {
  Dashboard: 'aperture-outline',
  Timeline: 'calendar-outline',
  Tasks: 'checkmark-circle-outline',
  Habits: 'repeat-outline',
  Routines: 'time-outline',
  History: 'stats-chart-outline',
};

export function MainTabs() {
  const theme = useTheme();
  const { isWide } = useResponsive();
  const insets = useSafeAreaInsets();
  // Tasks due today or overdue — an ambient "needs attention" count so the load
  // is visible from any tab, not only on the Tasks screen.
  const dueCount = useTasksStore(selectDueOrOverdue).length;

  // The bar has to grow with the OS text size or the labels clip against a
  // fixed 64pt. Capped at the same 1.4 ceiling the `label` type variant uses,
  // so a very large system size cannot eat the screen.
  const baseTabHeight = 64;
  const fontScale = Math.min(PixelRatio.getFontScale(), 1.4);
  const mobileTabHeight = baseTabHeight * fontScale + insets.bottom;

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: theme.colors.accentDeep,
        tabBarInactiveTintColor: theme.colors.textFaint,
        tabBarStyle: isWide
          ? { display: 'none' as const }
          : {
              // Match the screen background so the tab bar blends into the safe-area
              // "chin" instead of showing a distinct darker strip below the icons.
              backgroundColor: theme.colors.background,
              borderTopColor: theme.colors.borderSoft,
              borderTopWidth: 0.5,
              height: mobileTabHeight,
              paddingTop: spacing.sm,
              paddingBottom: Math.max(insets.bottom, 6),
            },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600' as const,
          marginTop: spacing['2xs'],
        },
        tabBarLabelPosition: 'below-icon' as const,
        tabBarIcon: ({ color, focused, size }) => (
          <Ionicons
            name={
              focused
                ? (ICONS[route.name].replace('-outline', '') as keyof typeof Ionicons.glyphMap)
                : ICONS[route.name]
            }
            size={size - 2}
            color={color}
          />
        ),
      })}
    >
      <Tab.Screen name="Dashboard" component={DashboardScreen} options={{ title: 'Today' }} />
      {/* The day grid sits next to Today: it answers "does today fit", which is
          the question you ask right after "what's on today". */}
      <Tab.Screen name="Timeline" component={TimelineScreen} options={{ title: 'Plan' }} />
      <Tab.Screen
        name="Tasks"
        component={TasksScreen}
        options={{
          tabBarBadge: dueCount > 0 ? dueCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: theme.colors.accentDeep,
            color: theme.colors.onPrimary,
            fontSize: 10,
          },
        }}
      />
      <Tab.Screen name="Habits" component={HabitsScreen} />
      <Tab.Screen name="Routines" component={RoutinesScreen} />
      <Tab.Screen name="History" component={HistoryScreen} options={{ title: 'History' }} />
    </Tab.Navigator>
  );
}
