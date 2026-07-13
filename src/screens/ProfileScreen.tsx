import { Ionicons } from '@expo/vector-icons';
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
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { useAuthStore } from '@/store/authStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useWellnessStore } from '@/store/wellnessStore';
import { longestStreak } from '@/utils';

type Nav = NativeStackNavigationProp<AppStackParamList>;

export function ProfileScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const profile = useAuthStore((s) => s.profile);

  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  const reflections = useReflectionStore((s) => s.reflections);
  const checkIns = useWellnessStore((s) => s.checkIns);
  const settings = useSettingsStore();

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
        <IconButton icon="chevron-back" onPress={() => navigation.goBack()} />
        <Text variant="title" style={{ flex: 1 }}>
          Profile
        </Text>
        <IconButton
          icon="settings-outline"
          tone="surface"
          size={20}
          onPress={() => navigation.navigate('Settings')}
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

        <Card onPress={() => navigation.navigate('Values')} padding={16} style={styles.reviewCard}>
          <View style={[styles.reviewIcon, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="compass-outline" size={18} color={theme.colors.accentDeep} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Values & vision</Text>
            <Text variant="caption" color="textMuted">
              The foundation everything ladders up to
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Card>

        <Card onPress={() => navigation.navigate('Goals')} padding={16} style={styles.reviewCard}>
          <View style={[styles.reviewIcon, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="flag-outline" size={18} color={theme.colors.accentDeep} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Goals</Text>
            <Text variant="caption" color="textMuted">
              Long-term goals, milestones & connected work
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Card>

        <Card
          onPress={() => navigation.navigate('WeeklyReview')}
          padding={16}
          style={styles.reviewCard}
        >
          <View style={[styles.reviewIcon, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="stats-chart-outline" size={18} color={theme.colors.accentDeep} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Weekly review</Text>
            <Text variant="caption" color="textMuted">
              Emotional patterns, mindset consistency & insights
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </Card>

        {settings.enabledModules.includes('shopping') && (
          <Card
            onPress={() => navigation.navigate('Shopping')}
            padding={16}
            style={styles.reviewCard}
          >
            <View style={[styles.reviewIcon, { backgroundColor: theme.colors.accentSoft }]}>
              <Ionicons name="basket-outline" size={18} color={theme.colors.accentDeep} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">Shopping</Text>
              <Text variant="caption" color="textMuted">
                Keep the essentials in one place
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Card>
        )}

        {settings.enabledModules.includes('medication') && (
          <Card
            onPress={() => navigation.navigate('Medication')}
            padding={16}
            style={styles.reviewCard}
          >
            <View style={[styles.reviewIcon, { backgroundColor: theme.colors.accentSoft }]}>
              <Ionicons name="medical-outline" size={18} color={theme.colors.accentDeep} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">Medication</Text>
              <Text variant="caption" color="textMuted">
                Track schedules and log doses
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Card>
        )}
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
  const theme = useTheme();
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
    paddingTop: 12,
    marginBottom: 16,
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 8 },
  identityText: { flex: 1, gap: 3 },
  section: { marginTop: 24, gap: 12 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  reviewCard: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 12 },
  reviewIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statTile: { width: '31.5%', gap: 6 },
  statIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  statValue: { fontSize: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  settingsBtn: { marginTop: 28 },
});
