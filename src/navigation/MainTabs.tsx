import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { WebSidebar } from '@/components/WebSidebar';
import { CommandPalette, type Command } from '@/components/CommandPalette';
import { DashboardScreen } from '@/screens/DashboardScreen';
import { TasksScreen } from '@/screens/TasksScreen';
import { HabitsScreen } from '@/screens/HabitsScreen';
import { RoutinesScreen } from '@/screens/RoutinesScreen';
import { AnalyticsScreen } from '@/screens/AnalyticsScreen';
import type { MainTabParamList, AppStackParamList } from './types';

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
  const { isWide } = useResponsive();
  const insets = useSafeAreaInsets();

  // Base bar height + bottom safe inset (home indicator) so the bar itself
  // extends edge-to-edge with the right background colour.
  const baseTabHeight = 64;
  const mobileTabHeight = baseTabHeight + insets.bottom;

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
              paddingBottom: Math.max(insets.bottom, 6),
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
        <CommandPaletteHost />
      </View>
    );
  }

  return tabs;
}

type Nav = NativeStackNavigationProp<AppStackParamList>;

function CommandPaletteHost() {
  const navigation = useNavigation<Nav>();

  const commands: Command[] = [
    // Navigate
    { id: 'go-today', group: 'Navigate', icon: 'aperture-outline', label: 'Go to Today', hint: 'Dashboard', keywords: ['dashboard', 'home'], onRun: () => navigation.navigate('Tabs', { screen: 'Dashboard' } as any) },
    { id: 'go-tasks', group: 'Navigate', icon: 'checkmark-circle-outline', label: 'Go to Tasks', onRun: () => navigation.navigate('Tabs', { screen: 'Tasks' } as any) },
    { id: 'go-habits', group: 'Navigate', icon: 'repeat-outline', label: 'Go to Habits', onRun: () => navigation.navigate('Tabs', { screen: 'Habits' } as any) },
    { id: 'go-routines', group: 'Navigate', icon: 'time-outline', label: 'Go to Routines', onRun: () => navigation.navigate('Tabs', { screen: 'Routines' } as any) },
    { id: 'go-insights', group: 'Navigate', icon: 'stats-chart-outline', label: 'Go to Insights', hint: 'Analytics', onRun: () => navigation.navigate('Tabs', { screen: 'Analytics' } as any) },
    { id: 'go-goals', group: 'Navigate', icon: 'flag-outline', label: 'Open Goals', onRun: () => navigation.navigate('Goals') },
    { id: 'go-values', group: 'Navigate', icon: 'heart-outline', label: 'Open Values', onRun: () => navigation.navigate('Values') },
    { id: 'go-cycle', group: 'Navigate', icon: 'leaf-outline', label: 'Open Cycle', onRun: () => navigation.navigate('Cycle') },
    { id: 'go-shopping', group: 'Navigate', icon: 'basket-outline', label: 'Open Shopping', keywords: ['list', 'groceries'], onRun: () => navigation.navigate('Shopping') },
    { id: 'go-medication', group: 'Navigate', icon: 'medical-outline', label: 'Open Medication', keywords: ['meds', 'pills', 'prescription'], onRun: () => navigation.navigate('Medication') },

    // Rituals
    { id: 'morning', group: 'Rituals', icon: 'partly-sunny-outline', label: 'Morning mindset', hint: 'Gratitude · Affirmation · Intention', keywords: ['gratitude', 'affirmation', 'intention'], onRun: () => navigation.navigate('MorningMindset') },
    { id: 'quickmood', group: 'Rituals', icon: 'happy-outline', label: 'Quick mood check-in', keywords: ['mood', 'emotion', 'feeling'], onRun: () => navigation.navigate('QuickMood') },
    { id: 'wellness', group: 'Rituals', icon: 'heart-circle-outline', label: 'Wellness check-in', keywords: ['mood', 'energy', 'stress'], onRun: () => navigation.navigate('Wellness') },
    { id: 'evening', group: 'Rituals', icon: 'moon-outline', label: 'Evening reflection', keywords: ['reflect', 'review', 'journal'], onRun: () => navigation.navigate('Reflection') },
    { id: 'weekly', group: 'Rituals', icon: 'leaf-outline', label: 'Weekly review', onRun: () => navigation.navigate('WeeklyReview') },

    // Settings
    { id: 'profile', group: 'Settings', icon: 'person-outline', label: 'Profile', onRun: () => navigation.navigate('Profile') },
    { id: 'settings', group: 'Settings', icon: 'settings-outline', label: 'Settings', onRun: () => navigation.navigate('Settings') },
    { id: 'customize', group: 'Settings', icon: 'options-outline', label: 'Customize dashboard', keywords: ['reorder', 'hide', 'personalize'], onRun: () => navigation.navigate('CustomizeDashboard') },
    { id: 'notifications', group: 'Settings', icon: 'notifications-outline', label: 'Notification settings', onRun: () => navigation.navigate('NotificationSettings') },
  ];

  return <CommandPalette commands={commands} />;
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
