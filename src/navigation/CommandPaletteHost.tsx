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
      onRun: () => navigation.navigate('Tabs', { screen: 'Dashboard' } as never),
    },
    {
      id: 'go-tasks',
      group: 'Navigate',
      icon: 'checkmark-circle-outline',
      label: 'Go to Tasks',
      onRun: () => navigation.navigate('Tabs', { screen: 'Tasks' } as never),
    },
    {
      id: 'go-habits',
      group: 'Navigate',
      icon: 'repeat-outline',
      label: 'Go to Habits',
      onRun: () => navigation.navigate('Tabs', { screen: 'Habits' } as never),
    },
    {
      id: 'go-routines',
      group: 'Navigate',
      icon: 'time-outline',
      label: 'Go to Routines',
      onRun: () => navigation.navigate('Tabs', { screen: 'Routines' } as never),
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
      id: 'evening',
      group: 'Rituals',
      icon: 'moon-outline',
      label: 'Evening reflection',
      keywords: ['reflect', 'review', 'journal'],
      onRun: () => navigation.navigate('Reflection'),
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
      id: 'notifications',
      group: 'Settings',
      icon: 'notifications-outline',
      label: 'Notification settings',
      onRun: () => navigation.navigate('NotificationSettings'),
    },
  ];

  return <CommandPalette commands={commands} />;
}
