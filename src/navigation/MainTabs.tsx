import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { WebSidebar } from '@/components/WebSidebar';
import { DashboardScreen } from '@/screens/DashboardScreen';
import { TasksScreen } from '@/screens/TasksScreen';
import { HabitsScreen } from '@/screens/HabitsScreen';
import { RoutinesScreen } from '@/screens/RoutinesScreen';
import { AnalyticsScreen } from '@/screens/AnalyticsScreen';
import type { MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();

const ICONS: Record<keyof MainTabParamList, keyof typeof Ionicons.glyphMap> = {
  Dashboard: 'aperture-outline',
  Tasks: 'checkmark-circle-outline',
  Habits: 'repeat-outline',
  Routines: 'time-outline',
  Analytics: 'stats-chart-outline',
};

export function MainTabs() {
  const theme = useTheme();
  const { isWide, isMobileWeb } = useResponsive();

  const mobileTabHeight = isMobileWeb ? 64 : Platform.OS === 'ios' ? 84 : 64;

  const tabs = (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: theme.colors.accentDeep,
        tabBarInactiveTintColor: theme.colors.textFaint,
        tabBarStyle: isWide
          ? { display: 'none' as const }
          : {
              backgroundColor: theme.colors.surface,
              borderTopColor: theme.colors.border,
              borderTopWidth: 0.5,
              height: mobileTabHeight,
              paddingTop: 8,
              ...(isMobileWeb ? { paddingBottom: 8 } : {}),
            },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600' as const,
          marginTop: 2,
        },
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
      <Tab.Screen name="Tasks" component={TasksScreen} />
      <Tab.Screen name="Habits" component={HabitsScreen} />
      <Tab.Screen name="Routines" component={RoutinesScreen} />
      <Tab.Screen name="Analytics" component={AnalyticsScreen} options={{ title: 'Insights' }} />
    </Tab.Navigator>
  );

  if (isWide) {
    return (
      <View style={styles.desktopLayout}>
        <WebSidebar />
        <View style={styles.mainContent}>{tabs}</View>
      </View>
    );
  }

  return tabs;
}

const styles = StyleSheet.create({
  desktopLayout: {
    flex: 1,
    flexDirection: 'row',
  },
  mainContent: {
    flex: 1,
  },
});
