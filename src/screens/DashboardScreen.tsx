import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { Card } from '@/components/Card';
import { Avatar } from '@/components/Avatar';
import { Divider } from '@/components/Divider';
import { ProgressRing } from '@/components/ProgressRing';
import { SectionHeader } from '@/components/SectionHeader';
import { FadeInView } from '@/components/FadeInView';
import { Skeleton } from '@/components/Skeleton';
import { TaskRow, TaskComposer, HabitsSummary, ActiveRoutineCard, MorningMindsetCard, GoalsSummary, ValuesPromptCard } from '@/features';
import { useTheme } from '@/hooks/useTheme';
import { useDailyOverview } from '@/hooks/useDailyOverview';
import { useAuthStore } from '@/store/authStore';
import { useTasksStore, selectDueToday } from '@/store/tasksStore';
import { useWellnessStore, selectTodayCheckIn } from '@/store/wellnessStore';
import { useReflectionStore, selectTodayReflection } from '@/store/reflectionStore';
import { greeting, formatLongDate } from '@/utils';
import type { AppStackParamList } from '@/navigation/types';

type Nav = NativeStackNavigationProp<AppStackParamList>;

export function DashboardScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const [composerOpen, setComposerOpen] = useState(false);

  const profile = useAuthStore((s) => s.profile);
  const overview = useDailyOverview();
  const dueToday = useTasksStore(selectDueToday);
  const toggleTask = useTasksStore((s) => s.toggle);
  const tasksLoaded = useTasksStore((s) => s.loaded);
  const checkIn = useWellnessStore(selectTodayCheckIn);
  const reflection = useReflectionStore(selectTodayReflection);

  const firstName = profile?.displayName?.split(' ')[0] ?? 'there';

  const habitRatio = overview.habitsTarget
    ? overview.habitsCompleted / overview.habitsTarget
    : 0;
  const routineRatio = overview.routinesActive
    ? overview.routinesCompleted / overview.routinesActive
    : 0;
  const taskRatio =
    overview.tasksDue + overview.tasksCompleted > 0
      ? overview.tasksCompleted / (overview.tasksDue + overview.tasksCompleted)
      : overview.tasksCompleted > 0
        ? 1
        : 0;
  const dayProgress = (habitRatio + routineRatio + taskRatio) / 3;

  return (
    <Screen scroll>
      {/* Greeting */}
      <View style={styles.header}>
        <View style={styles.greeting}>
          <Text variant="caption" color="textMuted">
            {formatLongDate()}
          </Text>
          <Text variant="title">
            {greeting()}, {firstName}.
          </Text>
        </View>
        <Pressable onPress={() => navigation.navigate('Profile')} accessibilityLabel="Open profile">
          <Avatar name={profile?.displayName ?? 'You'} />
        </Pressable>
      </View>

      {/* Hero — today at a glance */}
      {!tasksLoaded ? (
        <Card padding={20} style={styles.hero}>
          <View style={styles.heroRow}>
            <Skeleton width={92} height={92} radius={46} />
            <View style={styles.heroStats}>
              <Skeleton width="78%" height={14} />
              <Skeleton width="60%" height={14} />
              <Skeleton width="70%" height={14} />
            </View>
          </View>
        </Card>
      ) : (
        <FadeInView style={styles.hero}>
          <Card padding={20}>
            <View style={styles.heroRow}>
              <ProgressRing
                progress={dayProgress}
                size={92}
                strokeWidth={8}
                label={`${Math.round(dayProgress * 100)}%`}
                caption="today"
              />
              <View style={styles.heroStats}>
                <HeroStat
                  icon="checkmark-circle-outline"
                  label="Tasks due"
                  value={`${overview.tasksDue}`}
                  tone={theme.colors.info}
                />
                <HeroStat
                  icon="repeat-outline"
                  label="Habits"
                  value={`${overview.habitsCompleted}/${overview.habitsTarget}`}
                  tone={theme.colors.accent}
                />
                <HeroStat
                  icon="time-outline"
                  label="Routines"
                  value={`${overview.routinesCompleted}/${overview.routinesActive}`}
                  tone={theme.colors.warning}
                />
              </View>
            </View>
          </Card>
        </FadeInView>
      )}

      {/* Values nudge — self-dismisses once values are set (no empty gap when hidden) */}
      <ValuesPromptCard onOpen={() => navigation.navigate('Values')} />

      {/* Morning mindset */}
      <FadeInView delay={70} style={styles.section}>
        <MorningMindsetCard onOpen={() => navigation.navigate('MorningMindset')} />
      </FadeInView>

      {/* Active routine for the current time of day */}
      <FadeInView delay={140} style={styles.section}>
        <SectionHeader
          title="Right now"
          actionLabel="All routines"
          onAction={() => navigation.navigate('Tabs', { screen: 'Routines' })}
        />
        <ActiveRoutineCard
          onOpen={(routineId) => navigation.navigate('RoutinePlayer', { routineId })}
          onBuild={() => navigation.navigate('RoutineBuilder')}
        />
      </FadeInView>

      {/* Wellness + Reflection reminders */}
      <View style={[styles.reminders, styles.section]}>
        <ReminderTile
          icon="pulse-outline"
          title={checkIn ? 'Checked in' : 'Wellness check-in'}
          subtitle={
            checkIn ? `Mood ${checkIn.mood}/10 · Energy ${checkIn.energy}/10` : 'How are you, really?'
          }
          done={!!checkIn}
          onPress={() => navigation.navigate('Wellness')}
        />
        <ReminderTile
          icon="moon-outline"
          title={reflection ? 'Reflected' : 'Daily reflection'}
          subtitle={reflection ? 'Today’s entry is saved' : 'Close the day with intention'}
          done={!!reflection}
          onPress={() => navigation.navigate('Reflection')}
        />
      </View>

      {/* Tasks due */}
      <View style={styles.section}>
        <SectionHeader
          title="Due today"
          actionLabel="Add"
          onAction={() => setComposerOpen(true)}
        />
        <Card padding={4} style={styles.listCard}>
          {dueToday.length === 0 ? (
            <View style={styles.emptyInline}>
              <Ionicons name="sunny-outline" size={18} color={theme.colors.textMuted} />
              <Text variant="body" color="textMuted">
                Nothing due — a clear, open day.
              </Text>
            </View>
          ) : (
            dueToday.slice(0, 4).map((task, i) => (
              <View key={task.id} style={styles.taskWrap}>
                {i > 0 && <Divider />}
                <View style={styles.taskInner}>
                  <TaskRow task={task} onToggle={() => toggleTask(task.id)} />
                </View>
              </View>
            ))
          )}
        </Card>
      </View>

      {/* Habit progress */}
      <View style={styles.section}>
        <SectionHeader
          title="Habit rhythm"
          caption={`${overview.habitsCompleted} of ${overview.habitsTarget} done`}
          actionLabel="View all"
          onAction={() => navigation.navigate('Tabs', { screen: 'Habits' })}
        />
        <HabitsSummary
          onPressHabit={(id) => navigation.navigate('HabitDetail', { habitId: id })}
        />
      </View>

      {/* Goals */}
      <View style={styles.section}>
        <SectionHeader
          title="Goals"
          caption="The bigger picture"
          actionLabel="View all"
          onAction={() => navigation.navigate('Goals')}
        />
        <GoalsSummary
          onOpenGoal={(id) => navigation.navigate('GoalDetail', { goalId: id })}
          onAdd={() => navigation.navigate('Goals')}
        />
      </View>

      <TaskComposer visible={composerOpen} onClose={() => setComposerOpen(false)} />
    </Screen>
  );
}

function HeroStat({
  icon,
  label,
  value,
  tone,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  tone: string;
}) {
  return (
    <View style={styles.heroStat}>
      <View style={[styles.heroStatDot, { backgroundColor: tone }]} />
      <View style={{ flex: 1 }}>
        <Text variant="caption" color="textMuted">
          {label}
        </Text>
        <Text variant="bodyStrong">{value}</Text>
      </View>
      <Ionicons name={icon} size={16} color={tone} />
    </View>
  );
}

function ReminderTile({
  icon,
  title,
  subtitle,
  done,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  done: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Card onPress={onPress} padding={14} style={styles.reminderTile}>
      <View
        style={[
          styles.reminderIcon,
          { backgroundColor: done ? theme.colors.successSoft : theme.colors.accentSoft },
        ]}
      >
        <Ionicons
          name={done ? 'checkmark' : icon}
          size={18}
          color={done ? theme.colors.success : theme.colors.accentDeep}
        />
      </View>
      <Text variant="bodyStrong" numberOfLines={1}>
        {title}
      </Text>
      <Text variant="caption" color="textMuted" numberOfLines={1}>
        {subtitle}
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
    marginBottom: 20,
  },
  greeting: { gap: 4, flex: 1 },
  hero: { marginBottom: 16 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  heroStats: { flex: 1, gap: 12 },
  heroStat: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroStatDot: { width: 8, height: 8, borderRadius: 4 },
  reminders: { flexDirection: 'row', gap: 12, marginBottom: 8 },
  reminderTile: { flex: 1, gap: 8, minHeight: 104 },
  reminderIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  section: { marginTop: 20, gap: 12 },
  listCard: { paddingHorizontal: 12 },
  taskWrap: {},
  taskInner: {},
  emptyInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 18,
    paddingHorizontal: 8,
  },
});
