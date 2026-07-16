import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';
import { AnalyticsScreen } from '@/screens/AnalyticsScreen';
import { DashboardScreen } from '@/screens/DashboardScreen';
import { GoalsScreen } from '@/screens/GoalsScreen';
import { HabitsScreen } from '@/screens/HabitsScreen';
import { MedicationScreen } from '@/screens/MedicationScreen';
import { RoutinesScreen } from '@/screens/RoutinesScreen';
import { ShoppingScreen } from '@/screens/ShoppingScreen';
import { TasksScreen } from '@/screens/TasksScreen';

import type { AppStackParamList, MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();

const ICONS: Record<keyof MainTabParamList, keyof typeof Ionicons.glyphMap> = {
  Dashboard: 'aperture-outline',
  Tasks: 'checkmark-circle-outline',
  Habits: 'repeat-outline',
  Routines: 'time-outline',
  Shopping: 'basket-outline',
  Medication: 'medical-outline',
  Goals: 'flag-outline',
  Analytics: 'stats-chart-outline',
  MoreTab: 'ellipsis-horizontal-circle-outline',
};

type Nav = NativeStackNavigationProp<AppStackParamList>;

export function MainTabs() {
  const theme = useTheme();
  const { isWide } = useResponsive();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();

  const baseTabHeight = 64;
  const mobileTabHeight = baseTabHeight + insets.bottom;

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
      <Tab.Screen name="Shopping" component={ShoppingScreen} options={{ title: 'Shopping' }} />
      <Tab.Screen
        name="Medication"
        component={MedicationScreen}
        options={{ title: 'Medication' }}
      />
      <Tab.Screen name="Goals" component={GoalsScreen} options={{ title: 'Goals' }} />
      <Tab.Screen name="Analytics" component={AnalyticsScreen} options={{ title: 'Insights' }} />
      <Tab.Screen
        name="MoreTab"
        component={MoreTabPlaceholder}
        options={{
          title: 'More',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="ellipsis-horizontal-circle-outline" size={size - 2} color={color} />
          ),
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            navigation.navigate('More');
          },
        }}
      />
    </Tab.Navigator>
  );
}

/** Empty placeholder — the More tab always intercepts tabPress to push the More screen. */
function MoreTabPlaceholder() {
  return <View />;
}
