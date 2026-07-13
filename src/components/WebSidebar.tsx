import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useNavigationState } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useDailyOverview } from '@/hooks/useDailyOverview';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useAuthStore } from '@/store/authStore';
import { type AppModule, useSettingsStore } from '@/store/settingsStore';

import { Avatar } from './Avatar';
import { openCommandPalette } from './CommandPalette';
import { ProgressRing } from './ProgressRing';
import { Text } from './Text';

type Nav = NativeStackNavigationProp<AppStackParamList>;

interface NavItem {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
  tab: 'Dashboard' | 'Tasks' | 'Habits' | 'Routines' | 'Analytics';
}

const NAV_ITEMS: NavItem[] = [
  {
    key: 'dashboard',
    label: 'Today',
    icon: 'aperture-outline',
    iconActive: 'aperture',
    tab: 'Dashboard',
  },
  {
    key: 'tasks',
    label: 'Tasks',
    icon: 'checkmark-circle-outline',
    iconActive: 'checkmark-circle',
    tab: 'Tasks',
  },
  { key: 'habits', label: 'Habits', icon: 'repeat-outline', iconActive: 'repeat', tab: 'Habits' },
  { key: 'routines', label: 'Routines', icon: 'time-outline', iconActive: 'time', tab: 'Routines' },
  {
    key: 'analytics',
    label: 'Insights',
    icon: 'stats-chart-outline',
    iconActive: 'stats-chart',
    tab: 'Analytics',
  },
];

/** Rows in the "Life" sidebar section. A `module` value means the row only
 *  appears when that module is enabled in Settings. */
const EXTRA_ITEMS: {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  screen: keyof AppStackParamList;
  module?: AppModule;
}[] = [
  { key: 'goals', label: 'Goals', icon: 'flag-outline', screen: 'Goals', module: 'goals' },
  { key: 'cycle', label: 'Cycle', icon: 'leaf-outline', screen: 'Cycle', module: 'cycle' },
  {
    key: 'shopping',
    label: 'Shopping',
    icon: 'basket-outline',
    screen: 'Shopping',
    module: 'shopping',
  },
  {
    key: 'medication',
    label: 'Medication',
    icon: 'medical-outline',
    screen: 'Medication',
    module: 'medication',
  },
  { key: 'values', label: 'Values', icon: 'heart-outline', screen: 'Values' },
];

export function WebSidebar() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const profile = useAuthStore((s) => s.profile);
  const enabledModules = useSettingsStore((s) => s.enabledModules);
  const overview = useDailyOverview();

  const visibleExtras = EXTRA_ITEMS.filter(
    (item) => !item.module || enabledModules.includes(item.module),
  );

  const currentRoute = useNavigationState((state) => {
    if (!state) return 'Dashboard';
    const idx = state.index ?? 0;
    const route = state.routes[idx];
    if (!route) return 'Dashboard';
    if (route.name === 'Tabs') {
      // route.state is undefined until the tab navigator initialises; treat
      // that as "on the first tab" so Today lights up on cold start.
      const tabState: any = (route as any).state;
      const tabIdx = tabState?.index ?? 0;
      return tabState?.routes?.[tabIdx]?.name ?? 'Dashboard';
    }
    return route.name;
  });

  const habitRatio = overview.habitsTarget ? overview.habitsCompleted / overview.habitsTarget : 0;
  const routineRatio = overview.routinesActive
    ? overview.routinesCompleted / overview.routinesActive
    : 0;
  const taskTotal = overview.tasksDue + overview.tasksCompleted;
  const taskRatio = taskTotal > 0 ? overview.tasksCompleted / taskTotal : 0;
  const dayProgress = (habitRatio + routineRatio + taskRatio) / 3;

  return (
    <View
      style={[
        styles.sidebar,
        { backgroundColor: theme.colors.surface, borderRightColor: theme.colors.border },
      ]}
    >
      {/* Logo */}
      <View style={styles.logoWrap}>
        <View style={[styles.logoCircle, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="aperture" size={22} color={theme.colors.accentDeep} />
        </View>
        <Text variant="subheading" style={{ letterSpacing: -0.3 }}>
          LifeOS
        </Text>
      </View>

      {/* Today's progress */}
      <Pressable
        onPress={() => navigation.navigate('Tabs', { screen: 'Dashboard' } as any)}
        style={({ pressed }) => [
          styles.progressCard,
          { backgroundColor: theme.colors.backgroundDim, borderColor: theme.colors.borderSoft },
          pressed && { opacity: 0.8 },
        ]}
      >
        <ProgressRing
          progress={dayProgress}
          size={52}
          strokeWidth={4}
          label={`${Math.round(dayProgress * 100)}%`}
          labelSize={13}
        />
        <View style={styles.progressText}>
          <Text variant="bodyStrong" style={styles.progressTitle}>
            Today
          </Text>
          <Text variant="caption" color="textMuted">
            {overview.tasksCompleted}t · {overview.habitsCompleted}h · {overview.routinesCompleted}r
          </Text>
        </View>
      </Pressable>

      {/* Command palette hint (clickable) */}
      <Pressable
        onPress={openCommandPalette}
        accessibilityRole="button"
        accessibilityLabel="Open quick find"
        style={({ pressed }) => [
          styles.cmdHint,
          { borderColor: theme.colors.borderSoft },
          pressed && { opacity: 0.75, backgroundColor: theme.colors.backgroundDim },
        ]}
      >
        <Ionicons name="search-outline" size={14} color={theme.colors.textMuted} />
        <Text variant="caption" color="textMuted" style={{ flex: 1 }}>
          Quick find
        </Text>
        <View
          style={[
            styles.kbd,
            { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
          ]}
        >
          <Text variant="caption" color="textMuted" style={{ fontWeight: '600', fontSize: 11 }}>
            ⌘K
          </Text>
        </View>
      </Pressable>

      {/* Main nav */}
      <View style={styles.navSection}>
        <Text variant="label" color="textFaint" style={styles.sectionLabel}>
          NAVIGATE
        </Text>
        {NAV_ITEMS.map((item) => {
          const active = currentRoute === item.tab;
          return (
            <Pressable
              key={item.key}
              onPress={() => navigation.navigate('Tabs', { screen: item.tab } as any)}
              style={({ pressed }) => [
                styles.navItem,
                {
                  backgroundColor: active ? theme.colors.accentSoft : 'transparent',
                  borderRadius: theme.radius.md,
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons
                name={active ? item.iconActive : item.icon}
                size={20}
                color={active ? theme.colors.accentDeep : theme.colors.textSecondary}
              />
              <Text
                variant="body"
                style={{
                  color: active ? theme.colors.accentDeep : theme.colors.textSecondary,
                  fontWeight: active ? '600' : '400',
                }}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Extra screens */}
      <View style={styles.navSection}>
        <Text variant="label" color="textFaint" style={styles.sectionLabel}>
          LIFE
        </Text>
        {visibleExtras.map((item) => {
          const active = currentRoute === item.screen;
          return (
            <Pressable
              key={item.key}
              onPress={() => navigation.navigate(item.screen as any)}
              style={({ pressed }) => [
                styles.navItem,
                {
                  backgroundColor: active ? theme.colors.accentSoft : 'transparent',
                  borderRadius: theme.radius.md,
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons
                name={item.icon}
                size={20}
                color={active ? theme.colors.accentDeep : theme.colors.textSecondary}
              />
              <Text
                variant="body"
                style={{
                  color: active ? theme.colors.accentDeep : theme.colors.textSecondary,
                  fontWeight: active ? '600' : '400',
                }}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Spacer */}
      <View style={{ flex: 1 }} />

      {/* Profile */}
      <Pressable
        onPress={() => navigation.navigate('Profile')}
        style={({ pressed }) => [
          styles.profileRow,
          { borderTopColor: theme.colors.borderSoft },
          pressed && { opacity: 0.7 },
        ]}
      >
        <Avatar name={profile?.displayName ?? 'You'} size={34} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {profile?.displayName ?? 'You'}
          </Text>
        </View>
        <Ionicons name="settings-outline" size={18} color={theme.colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    width: 240,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingTop: 20,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  logoWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingBottom: 20,
  },
  logoCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingLeft: 10,
    paddingRight: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 20,
  },
  progressText: {
    flex: 1,
    gap: 3,
  },
  progressTitle: {
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: -0.1,
  },
  cmdHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 16,
  },
  kbd: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
  },
  navSection: {
    gap: 2,
    marginBottom: 16,
  },
  sectionLabel: {
    paddingHorizontal: 10,
    paddingBottom: 6,
    paddingTop: 4,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
});
