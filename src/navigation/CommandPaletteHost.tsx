import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';

import { type Command, CommandPalette } from '@/components/CommandPalette';

import type { AppStackParamList } from './types';

type Nav = NativeStackNavigationProp<AppStackParamList>;

export function CommandPaletteHost() {
  const navigation = useNavigation<Nav>();

  const commands: Command[] = [
    {
      id: 'go-today',
      group: 'Navigate',
      icon: 'aperture-outline',
      label: 'Go to Today',
      hint: 'Dashboard',
      keywords: ['dashboard', 'home'],
      onRun: () => navigation.navigate('Tabs', { screen: 'Dashboard' } as any),
    },
    {
      id: 'go-tasks',
      group: 'Navigate',
      icon: 'checkmark-circle-outline',
      label: 'Go to Tasks',
      onRun: () => navigation.navigate('Tabs', { screen: 'Tasks' } as any),
    },
    {
      id: 'go-habits',
      group: 'Navigate',
      icon: 'repeat-outline',
      label: 'Go to Habits',
      onRun: () => navigation.navigate('Tabs', { screen: 'Habits' } as any),
    },
    {
      id: 'go-routines',
      group: 'Navigate',
      icon: 'time-outline',
      label: 'Go to Routines',
      onRun: () => navigation.navigate('Tabs', { screen: 'Routines' } as any),
    },
    {
      id: 'go-insights',
      group: 'Navigate',
      icon: 'stats-chart-outline',
      label: 'Go to Insights',
      hint: 'Analytics',
      onRun: () => navigation.navigate('Tabs', { screen: 'Analytics' } as any),
    },
    {
      id: 'go-goals',
      group: 'Navigate',
      icon: 'flag-outline',
      label: 'Open Goals',
      onRun: () => navigation.navigate('Goals'),
    },
    {
      id: 'go-values',
      group: 'Navigate',
      icon: 'heart-outline',
      label: 'Open Values',
      onRun: () => navigation.navigate('Values'),
    },
    {
      id: 'go-cycle',
      group: 'Navigate',
      icon: 'leaf-outline',
      label: 'Open Cycle',
      onRun: () => navigation.navigate('Cycle'),
    },
    {
      id: 'go-shopping',
      group: 'Navigate',
      icon: 'basket-outline',
      label: 'Open Shopping',
      keywords: ['list', 'groceries'],
      onRun: () => navigation.navigate('Shopping'),
    },
    {
      id: 'go-medication',
      group: 'Navigate',
      icon: 'medical-outline',
      label: 'Open Medication',
      keywords: ['meds', 'pills', 'prescription'],
      onRun: () => navigation.navigate('Medication'),
    },

    {
      id: 'morning',
      group: 'Rituals',
      icon: 'partly-sunny-outline',
      label: 'Morning mindset',
      hint: 'Gratitude · Affirmation · Intention',
      keywords: ['gratitude', 'affirmation', 'intention'],
      onRun: () => navigation.navigate('MorningMindset'),
    },
    {
      id: 'quickmood',
      group: 'Rituals',
      icon: 'happy-outline',
      label: 'Quick mood check-in',
      keywords: ['mood', 'emotion', 'feeling'],
      onRun: () => navigation.navigate('QuickMood'),
    },
    {
      id: 'wellness',
      group: 'Rituals',
      icon: 'heart-circle-outline',
      label: 'Wellness check-in',
      keywords: ['mood', 'energy', 'stress'],
      onRun: () => navigation.navigate('Wellness'),
    },
    {
      id: 'evening',
      group: 'Rituals',
      icon: 'moon-outline',
      label: 'Evening reflection',
      keywords: ['reflect', 'review', 'journal'],
      onRun: () => navigation.navigate('Reflection'),
    },
    {
      id: 'weekly',
      group: 'Rituals',
      icon: 'leaf-outline',
      label: 'Weekly review',
      onRun: () => navigation.navigate('WeeklyReview'),
    },

    {
      id: 'profile',
      group: 'Settings',
      icon: 'person-outline',
      label: 'Profile',
      onRun: () => navigation.navigate('Profile'),
    },
    {
      id: 'settings',
      group: 'Settings',
      icon: 'settings-outline',
      label: 'Settings',
      onRun: () => navigation.navigate('Settings'),
    },
    {
      id: 'customize',
      group: 'Settings',
      icon: 'options-outline',
      label: 'Customize dashboard',
      keywords: ['reorder', 'hide', 'personalize'],
      onRun: () => navigation.navigate('CustomizeDashboard'),
    },
    {
      id: 'notifications',
      group: 'Settings',
      icon: 'notifications-outline',
      label: 'Notification settings',
      onRun: () => navigation.navigate('NotificationSettings'),
    },
  ];

  return <CommandPalette commands={commands} />;
}
