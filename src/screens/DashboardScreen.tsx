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
import { MorningRitualCard, CheckInCard, EveningReflectionCard, TaskRow, TaskComposer, HabitsSummary, ActiveRoutineCard, GoalsSummary, GettingStartedCard, ReviewPromptCard, CycleCard, type SetupTarget } from '@/features';
import { useTheme } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { useDailyOverview } from '@/hooks/useDailyOverview';
import { useAuthStore } from '@/store/authStore';
import { useTasksStore, selectDueToday } from '@/store/tasksStore';
import { greeting, formatLongDate } from '@/utils';
import type { AppStackParamList } from '@/navigation/types';

type Nav = NativeStackNavigationProp<AppStackParamList>;

export function DashboardScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const { isDesktop } = useResponsive();
  const [composerOpen, setComposerOpen] = useState(false);

  const profile = useAuthStore((s) => s.profile);
  const overview = useDailyOverview();
  const dueToday = useTasksStore(selectDueToday);
  const toggleTask = useTasksStore((s) => s.toggle);
  const tasksLoaded = useTasksStore((s) => s.loaded);

  const firstName = profile?.displayName?.split(' ')[0] ?? 'there';

  function goToSetup(target: SetupTarget) {
    switch (target) {
      case 'values':
        return navigation.navigate('Values');
      case 'habits':
        return navigation.navigate('Tabs', { screen: 'Habits' });
      case 'tasks':
        return navigation.navigate('Tabs', { screen: 'Tasks' });
      case 'routines':
        return navigation.navigate('Tabs', { screen: 'Routines' });
      case 'morning':
        return navigation.navigate('MorningMindset');
      case 'wellness':
        return navigation.navigate('Wellness');
      case 'goals':
        return navigation.navigate('Goals');
    }
  }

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
                  label="Tasks"
                  value={`${overview.tasksCompleted}/${overview.tasksCompleted + overview.tasksDue}`}
                  tone={theme.colors.info}
                  onPress={() => navigation.navigate('Tabs', { screen: 'Tasks' })}
                />
                <HeroStat
                  icon="repeat-outline"
                  label="Habits"
                  value={`${overview.habitsCompleted}/${overview.habitsTarget}`}
                  tone={theme.colors.accent}
                  onPress={() => navigation.navigate('Tabs', { screen: 'Habits' })}
                />
                <HeroStat
                  icon="time-outline"
                  label="Routines"
                  value={`${overview.routinesCompleted}/${overview.routinesActive}`}
                  tone={theme.colors.warning}
                  onPress={() => navigation.navigate('Tabs', { screen: 'Routines' })}
                />
              </View>
            </View>
          </Card>
        </FadeInView>
      )}

      {/* Daily ritual flow — two-column on desktop */}
      <View style={isDesktop ? styles.grid2 : undefined}>
        <FadeInView delay={40} style={isDesktop ? [styles.section, styles.gridItem] : styles.section}>
          <MorningRitualCard onOpen={() => navigation.navigate('MorningMindset')} />
        </FadeInView>

        <FadeInView delay={60} style={isDesktop ? [styles.section, styles.gridItem] : styles.section}>
          <CheckInCard onFullCheckIn={() => navigation.navigate('Wellness')} />
        </FadeInView>
      </View>

      <FadeInView delay={80} style={styles.section}>
        <EveningReflectionCard onOpen={() => navigation.navigate('Reflection')} />
      </FadeInView>

      {/* Getting-started arc — self-dismisses once set up (no empty gap when hidden) */}
      <GettingStartedCard onNavigate={goToSetup} />

      {/* Review cadence — gentle weekly / quarterly step-back nudge */}
      <ReviewPromptCard
        onOpenReview={() => navigation.navigate('WeeklyReview')}
        onRevisitValues={() => navigation.navigate('Values')}
      />

      {/* Cycle + active routine — side by side on desktop */}
      <View style={isDesktop ? styles.grid2 : undefined}>
        <FadeInView delay={120} style={isDesktop ? [styles.section, styles.gridItem] : styles.section}>
          <CycleCard onOpen={() => navigation.navigate('Cycle')} />
        </FadeInView>

        <FadeInView delay={140} style={isDesktop ? [styles.section, styles.gridItem] : styles.section}>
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
      </View>

      {/* Tasks due — full width */}
      <View style={styles.section}>
        <SectionHeader
          title="Due today"
          caption={dueToday.length > 0 ? `${dueToday.length} left` : undefined}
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

      {/* Habits + Goals — two-column on desktop */}
      <View style={isDesktop ? styles.grid2 : undefined}>
        <View style={isDesktop ? [styles.section, styles.gridItem] : styles.section}>
          <SectionHeader
            title="Habit rhythm"
            caption={overview.habitsTarget > 0 ? `${overview.habitsCompleted} of ${overview.habitsTarget} done` : 'No habits yet'}
            actionLabel="View all"
            onAction={() => navigation.navigate('Tabs', { screen: 'Habits' })}
          />
          <HabitsSummary
            onPressHabit={(id) => navigation.navigate('HabitDetail', { habitId: id })}
          />
        </View>

        <View style={isDesktop ? [styles.section, styles.gridItem] : styles.section}>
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
      </View>

      <TaskComposer visible={composerOpen} onClose={() => setComposerOpen(false)} defaultDueToday />
    </Screen>
  );
}

function HeroStat({
  icon,
  label,
  value,
  tone,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  tone: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.heroStat, pressed && onPress ? { opacity: 0.55 } : null]}
    >
      <View style={[styles.heroStatDot, { backgroundColor: tone }]} />
      <View style={{ flex: 1 }}>
        <Text variant="caption" color="textMuted">
          {label}
        </Text>
        <Text variant="bodyStrong">{value}</Text>
      </View>
      <Ionicons name={icon} size={16} color={tone} />
    </Pressable>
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
  section: { marginTop: 20, gap: 12 },
  grid2: {
    flexDirection: 'row',
    gap: 16,
  },
  gridItem: {
    flex: 1,
  },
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
