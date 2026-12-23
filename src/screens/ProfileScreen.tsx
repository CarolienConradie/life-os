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
import { spacing } from '@/constants/theme';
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
  const navigation = useNavigation<Nav>();
  const profile = useAuthStore((s) => s.profile);

  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  const reflections = useReflectionStore((s) => s.reflections);
  const checkIns = useMoodCheckInStore((s) => s.checkIns);

  // Shown with its count when there is one, and without when there is not,
  // rather than hidden on zero, which would make the feature undiscoverable
  // until the day it already mattered.
  const conflicts = useConflictLog((s) => s.conflicts);
  const openConflictCount = useMemo(() => {
    const uid = currentUserId();
    return conflicts.filter((c) => c.userId === uid && !c.restoredAt).length;
  }, [conflicts]);

  // Life analytics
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
        <Text variant="title" heading={1} style={{ flex: 1 }}>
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

      {/* Counts */}
      <View style={styles.section}>
        <SectionHeader title="So far" />
        <Card padding={16} style={styles.counts}>
          <Count label="Tasks done" value={`${analytics.tasksDone}`} />
          <Count label="Best habit streak" value={`${analytics.bestStreak}`} />
          <Count label="Active habits" value={`${analytics.habitsActive}`} />
          <Count label="Reflections" value={`${analytics.reflections}`} />
          <Count label="Check-ins" value={`${checkIns.length}`} />
          <Count
            label="Average mood, last 7 days"
            value={analytics.avgMood ? analytics.avgMood.toFixed(1) : '–'}
          />
        </Card>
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
              <Chip key={f!.id} label={f!.label} icon={f!.icon as keyof typeof Ionicons.glyphMap} />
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
              <Chip key={w!.id} label={w!.label} icon={w!.icon as keyof typeof Ionicons.glyphMap} />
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

function Count({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.count}>
      <Text variant="body" color="textSecondary">
        {label}
      </Text>
      <Text variant="bodyStrong" style={styles.countValue}>
        {value}
      </Text>
    </View>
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
  counts: { gap: spacing.md },
  count: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  countValue: { fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  settingsBtn: { marginTop: spacing['3xl'] },
});
