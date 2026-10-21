import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useNavigationState } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/constants/theme';
import { useDailyOverview } from '@/hooks/useDailyOverview';
import { useTaskLists } from '@/hooks/useTaskLists';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList, MainTabParamList } from '@/navigation/types';
import { useAuthStore } from '@/store/authStore';
import { type AppModule, useSettingsStore } from '@/store/settingsStore';
import { selectDueOrOverdue, useTasksStore } from '@/store/tasksStore';
import { shortcutLabel } from '@/utils/keyboard';

import { Avatar } from './Avatar';
import { openCommandPalette } from './CommandPalette';
import { ProgressRing } from './ProgressRing';
import { Text } from './Text';

type Nav = NativeStackNavigationProp<AppStackParamList>;

/** The slice of a nested navigator's state the sidebar reads to highlight the
 *  active tab. Deliberately minimal — React Navigation's full state type is
 *  awkward to thread through `useNavigationState`. */
interface NavigationSubState {
  index?: number;
  routes?: { name?: string }[];
}

interface NavItem {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
  tab: keyof MainTabParamList;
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
    key: 'timeline',
    label: 'Plan',
    icon: 'calendar-outline',
    iconActive: 'calendar',
    tab: 'Timeline',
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
];

/**
 * Rows in the "Life" sidebar section. A `module` value means the row only
 * appears when that module is enabled in Settings.
 *
 * Empty while the product is scoped to its six core experiences — every row
 * this list used to hold (Goals, Cycle, Shopping, Medication, Values) belongs
 * to a retired module. Kept as the extension point: a revived feature adds its
 * row back here with its `module` id and the filter below does the rest.
 */
const EXTRA_ITEMS: {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  screen: keyof AppStackParamList;
  module?: AppModule;
}[] = [
  // Desktop keeps History in the rail: the crowding that pushed it off the
  // mobile tab bar is a bottom-bar constraint, and there is room here.
  { key: 'history', label: 'History', icon: 'stats-chart-outline', screen: 'History' },
  // History's companion: what the log *shows*. The baseline audit used to sit
  // beside it as a third row, which asked the reader to choose between two
  // stats pages before knowing which question they had — it is now a section
  // inside Analytics.
  { key: 'analytics', label: 'Analytics', icon: 'trending-up-outline', screen: 'Analytics' },
];

/** "1 routine" / "2 routines" — the count is announced, so it has to agree. */
function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** How many lists the sidebar names before "All lists". */
const SIDEBAR_LISTS = 6;

export function WebSidebar() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const profile = useAuthStore((s) => s.profile);
  const enabledModules = useSettingsStore((s) => s.enabledModules);
  const overview = useDailyOverview();
  const dueCount = useTasksStore(selectDueOrOverdue).length;
  const tasksOn = enabledModules.includes('tasks');
  const lists = useTaskLists().filter((l) => !l.archived);

  const visibleExtras = EXTRA_ITEMS.filter(
    (item) => !item.module || enabledModules.includes(item.module),
  );

  /**
   * The route the rail should highlight.
   *
   * Returns `null` rather than guessing when the tab navigator has no state of
   * its own yet — which happens on cold start, and again on the frame you
   * return to the tabs from a stack screen like History. Guessing "first tab"
   * there is what made the highlight jump to Today for a frame on the way to
   * Habits: the page was already right, the rail was answering from a state
   * that had not been rebuilt yet.
   *
   * The pending `screen` param covers that frame — a navigate to
   * `Tabs, { screen: 'Habits' }` carries the destination before the tab
   * navigator has processed it.
   */
  const currentRoute = useNavigationState<AppStackParamList, string | null>((state) => {
    if (!state) return null;
    const idx = state.index ?? 0;
    const route = state.routes[idx];
    if (!route) return null;
    if (route.name === 'Tabs') {
      const tabState = (route as { state?: NavigationSubState }).state;
      const tabIdx = tabState?.index ?? 0;
      const fromState = tabState?.routes?.[tabIdx]?.name;
      const pending = (route.params as { screen?: string } | undefined)?.screen;
      return fromState ?? pending ?? null;
    }
    return route.name;
  });

  // Last route we could actually resolve. Holding it means an unresolvable
  // frame keeps the previous highlight rather than flashing a wrong one, and
  // the very first render (before anything has resolved) falls back to Today,
  // which is where a cold start lands.
  const lastResolved = useRef('Dashboard');
  if (currentRoute) lastResolved.current = currentRoute;
  const activeRoute = currentRoute ?? lastResolved.current;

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
        onPress={() => navigation.navigate('Tabs', { screen: 'Dashboard' } as never)}
        accessibilityRole="button"
        // The visible row is "2t · 4h · 1r", which is unreadable aloud; this is
        // the same three numbers as words.
        accessibilityLabel={`Today's progress: ${Math.round(dayProgress * 100)}%. ${plural(
          overview.tasksCompleted,
          'task',
        )}, ${plural(overview.habitsCompleted, 'habit')}, ${plural(
          overview.routinesCompleted,
          'routine',
        )} completed. Go to Today.`}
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
            {shortcutLabel('K')}
          </Text>
        </View>
      </Pressable>

      {/* The sections scroll between the search and the profile, so the lists
          (item 12) never push the profile off a short window. */}
      <ScrollView style={styles.navScroll} showsVerticalScrollIndicator={false}>
        {/* Main nav */}
        <View style={styles.navSection}>
          <Text variant="label" color="textFaint" style={styles.sectionLabel}>
            NAVIGATE
          </Text>
          {NAV_ITEMS.map((item) => {
            const active = activeRoute === item.tab;
            return (
              <Pressable
                key={item.key}
                onPress={() => navigation.navigate('Tabs', { screen: item.tab } as never)}
                accessibilityRole="button"
                accessibilityLabel={
                  item.tab === 'Tasks' && dueCount > 0
                    ? `${item.label}, ${dueCount} due`
                    : item.label
                }
                // Both spellings, per the note in `Checkbox`: `accessibilityState`
                // is what native reads, and react-native-web does not translate
                // it. `aria-current` rather than `aria-selected` because these are
                // navigation destinations, not options in a group — and
                // `aria-selected` is not a valid attribute on a button, so it
                // would be dropped or flagged rather than announced.
                accessibilityState={{ selected: active }}
                aria-current={active ? 'page' : undefined}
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
                {item.tab === 'Tasks' && dueCount > 0 && (
                  <View style={[styles.navBadge, { backgroundColor: theme.colors.accentDeep }]}>
                    <Text
                      style={{ color: theme.colors.onPrimary, fontSize: 11, fontWeight: '700' }}
                    >
                      {dueCount}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        {/* Extra screens — hidden entirely when there are none, so the "LIFE"
          heading never sits alone. */}
        {visibleExtras.length > 0 && (
          <View style={styles.navSection}>
            <Text variant="label" color="textFaint" style={styles.sectionLabel}>
              LIFE
            </Text>
            {visibleExtras.map((item) => {
              const active = activeRoute === item.screen;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => navigation.navigate(item.screen as never)}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  accessibilityState={{ selected: active }}
                  aria-current={active ? 'page' : undefined}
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
        )}

        {/* Task lists (item 12): the first few, small, and the way to all of them. */}
        {tasksOn && (
          <View style={styles.navSection}>
            <Text variant="label" color="textFaint" style={styles.sectionLabel}>
              LISTS
            </Text>
            {lists.slice(0, SIDEBAR_LISTS).map((l) => (
              <Pressable
                key={l.id}
                onPress={() => navigation.navigate('TaskList', { listId: l.id })}
                accessibilityRole="button"
                accessibilityLabel={`List: ${l.label}`}
                style={({ pressed }) => [styles.listItem, pressed && { opacity: 0.7 }]}
              >
                <View style={[styles.listDot, { backgroundColor: l.color }]} />
                <Text variant="caption" color="textSecondary" numberOfLines={1} style={{ flex: 1 }}>
                  {l.label}
                </Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() => navigation.navigate('Lists')}
              accessibilityRole="button"
              accessibilityLabel="All lists"
              style={({ pressed }) => [styles.listItem, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="ellipsis-horizontal" size={12} color={theme.colors.textFaint} />
              <Text variant="caption" color="textMuted">
                {lists.length > SIDEBAR_LISTS ? `All ${lists.length} lists` : 'All lists'}
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>

      {/* Profile */}
      <Pressable
        onPress={() => navigation.navigate('Profile')}
        accessibilityRole="button"
        accessibilityLabel={`${profile?.displayName ?? 'You'} — profile and settings`}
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
    paddingTop: spacing.xl,
    paddingHorizontal: spacing['md+'],
    paddingBottom: spacing.md,
  },
  logoWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xl,
  },
  logoCircle: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    paddingLeft: spacing['sm+'],
    paddingRight: spacing['md+'],
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.xl,
  },
  progressText: {
    flex: 1,
    gap: spacing.xs,
  },
  progressTitle: {
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: -0.1,
  },
  cmdHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.lg,
  },
  kbd: {
    paddingHorizontal: spacing['xs+'],
    paddingVertical: spacing['2xs'],
    borderRadius: radius.xs,
    borderWidth: StyleSheet.hairlineWidth,
  },
  navSection: {
    gap: spacing['2xs'],
    marginBottom: spacing.lg,
  },
  navScroll: { flex: 1 },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  listDot: { width: 8, height: 8, borderRadius: radius.full },
  sectionLabel: {
    paddingHorizontal: spacing['sm+'],
    paddingBottom: spacing['xs+'],
    paddingTop: spacing.xs,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing.sm,
  },
  navBadge: {
    marginLeft: 'auto',
    minWidth: 20,
    height: 20,
    borderRadius: radius.full,
    paddingHorizontal: spacing['xs+'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.xs,
  },
});
