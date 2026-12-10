import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { Text } from '@/components/Text';
import { FOCUS_AREAS, WELLNESS_PRIORITIES } from '@/constants/options';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useConflictLog } from '@/services/conflictLog';
import { useAuthStore } from '@/store/authStore';
import { currentUserId } from '@/store/currentUser';
import { useHabitsStore } from '@/store/habitsStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useTasksStore } from '@/store/tasksStore';
import { longestStreak } from '@/utils';

type Nav = NativeStackNavigationProp<AppStackParamList>;

export function ProfileScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const profile = useAuthStore((s) => s.profile);

  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  const reflections = useReflectionStore((s) => s.reflections);
  const checkIns = useMoodCheckInStore((s) => s.checkIns);

  // Shown with its count when there is one, and without when there is not —
  // rather than hidden on zero, which would make the feature undiscoverable
  // until the day it already mattered.
  const conflicts = useConflictLog((s) => s.conflicts);
  const openConflictCount = useMemo(() => {
    const uid = currentUserId();
    return conflicts.filter((c) => c.userId === uid && !c.restoredAt).length;
  }, [conflicts]);

  // ── Life analytics ─────────────────────────────────────────────────────────
  const analytics = useMemo(() => {
    const tasksDone = tasks.filter((t) => t.completed).length;
    const bestStreak = habits.reduce((max, h) => Math.max(max, longestStreak(h)), 0);
    const recentMoods = checkIns.slice(0, 7).map((c) => c.mood);
    const avgMood =
      recentMoods.length > 0 ? recentMoods.reduce((a, b) => a + b, 0) / recentMoods.length : 0;
    return {
      tasksDone,
      bestStreak,
      reflections: reflections.length,
      avgMood,
      habitsActive: habits.filter((h) => !h.archived).length,
    };
  }, [tasks, habits, reflections, checkIns]);

  const focusLabels = (profile?.focusAreas ?? [])
    .map((id) => FOCUS_AREAS.find((f) => f.id === id))
    .filter(Boolean);
  const wellnessLabels = (profile?.wellnessPriorities ?? [])
    .map((id) => WELLNESS_PRIORITIES.find((w) => w.id === id))
    .filter(Boolean);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <Text variant="title" style={{ flex: 1 }}>
          Profile
        </Text>
        <IconButton
          icon="settings-outline"
          tone="surface"
          size={20}
          onPress={() => navigation.navigate('Settings')}
          accessibilityLabel="Open settings"
        />
      </View>

      {/* Identity */}
      <Card padding={20} style={styles.identity}>
        <Avatar name={profile?.displayName ?? 'You'} size={64} />
        <View style={styles.identityText}>
          <Text variant="heading">{profile?.displayName ?? 'Friend'}</Text>
          <Text variant="caption" color="textMuted">
            {profile?.email ?? 'Local profile'}
          </Text>
        </View>
      </Card>

      {/* Life analytics */}
      <View style={styles.section}>
        <SectionHeader title="Life analytics" caption="Your quiet progress" />
        <View style={styles.statGrid}>
          <StatTile
            icon="checkmark-done-outline"
            value={`${analytics.tasksDone}`}
            label="Tasks done"
            tone={theme.colors.info}
          />
          <StatTile
            icon="flame-outline"
            value={`${analytics.bestStreak}`}
            label="Best streak"
            tone={theme.colors.danger}
          />
          <StatTile
            icon="repeat-outline"
            value={`${analytics.habitsActive}`}
            label="Active habits"
            tone={theme.colors.accent}
          />
          <StatTile
            icon="moon-outline"
            value={`${analytics.reflections}`}
            label="Reflections"
            tone={theme.colors.accentDeep}
          />
          <StatTile
            icon="happy-outline"
            value={analytics.avgMood ? analytics.avgMood.toFixed(1) : '—'}
            label="Avg mood (7d)"
            tone={theme.colors.warning}
          />
          <StatTile
            icon="pulse-outline"
            value={`${checkIns.length}`}
            label="Check-ins"
            tone={theme.colors.success}
          />
        </View>
      </View>

      {/* Focus areas */}
      <View style={styles.section}>
        <SectionHeader title="Focus areas" />
        <View style={styles.chips}>
          {focusLabels.length === 0 ? (
            <Text variant="body" color="textMuted">
              No focus areas set.
            </Text>
          ) : (
            focusLabels.map((f) => (
              <Chip
                key={f!.id}
                label={f!.label}
                icon={f!.icon as keyof typeof Ionicons.glyphMap}
                selected
              />
            ))
          )}
        </View>
      </View>

      {/* Wellness priorities */}
      <View style={styles.section}>
        <SectionHeader title="Wellness priorities" />
        <View style={styles.chips}>
          {wellnessLabels.length === 0 ? (
            <Text variant="body" color="textMuted">
              No priorities set.
            </Text>
          ) : (
            wellnessLabels.map((w) => (
              <Chip
                key={w!.id}
                label={w!.label}
                icon={w!.icon as keyof typeof Ionicons.glyphMap}
                tone={theme.colors.info}
                selected
              />
            ))
          )}
        </View>
      </View>

      <Button
        label="History"
        variant="secondary"
        icon="stats-chart-outline"
        onPress={() => navigation.navigate('History')}
        style={styles.settingsBtn}
      />

      <Button
        label="Analytics"
        variant="secondary"
        icon="trending-up-outline"
        onPress={() => navigation.navigate('Analytics')}
        style={styles.settingsBtn}
      />

      <Button
        label={
          openConflictCount > 0 ? `Overwritten edits (${openConflictCount})` : 'Overwritten edits'
        }
        variant="secondary"
        icon="git-compare-outline"
        onPress={() => navigation.navigate('Conflicts')}
        style={styles.settingsBtn}
      />

      <Button
        label="Settings & preferences"
        variant="secondary"
        icon="settings-outline"
        onPress={() => navigation.navigate('Settings')}
        style={styles.settingsBtn}
      />

      {__DEV__ && (
        <Button
          label="Design system · showcase"
          variant="ghost"
          icon="color-palette-outline"
          onPress={() => navigation.navigate('Showcase')}
          style={styles.settingsBtn}
        />
      )}
    </Screen>
  );
}

function StatTile({
  icon,
  value,
  label,
  tone,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  label: string;
  tone: string;
}) {
  return (
    <Card padding={16} style={styles.statTile}>
      <View style={[styles.statIcon, { backgroundColor: tone + '1A' }]}>
        <Ionicons name={icon} size={16} color={tone} />
      </View>
      <Text variant="title" style={styles.statValue}>
        {value}
      </Text>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    marginBottom: spacing.lg,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    marginBottom: spacing.sm,
  },
  identityText: { flex: 1, gap: spacing.xs },
  section: { marginTop: spacing['2xl'], gap: spacing.md },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['sm+'] },
  reviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    marginTop: spacing.md,
  },
  reviewIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Three to a row. A fixed 31.5% plus two gaps came to the full width of a
  // phone, so rounding pushed the third tile onto its own row and left the
  // right third of every row empty. A smaller base that grows to fill fits.
  statTile: { flexGrow: 1, flexBasis: '30%', gap: spacing['xs+'] },
  statIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing['2xs'],
  },
  statValue: { fontSize: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  settingsBtn: { marginTop: spacing['3xl'] },
});
