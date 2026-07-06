import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { ProgressRing } from '@/components/ProgressRing';
import { HabitCard, HabitComposer, HabitSkipSheet, GraceBanner } from '@/features';
import { useTheme } from '@/hooks/useTheme';
import { useHabitsStore, selectActiveHabits } from '@/store/habitsStore';
import { useSettingsStore } from '@/store/settingsStore';
import { HABIT_CATEGORIES } from '@/constants/habits';
import { animateLayout, isPeriodComplete, todayISO } from '@/utils';
import type { Habit, HabitCategory } from '@/types';
import type { AppStackParamList } from '@/navigation/types';

type Nav = NativeStackNavigationProp<AppStackParamList>;
type Filter = HabitCategory | 'all';

export function HabitsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const allHabits = useHabitsStore(selectActiveHabits);
  const toggleToday = useHabitsStore((s) => s.toggleToday);
  const customCats = useSettingsStore((s) => s.customHabitCategories);
  const [composerOpen, setComposerOpen] = useState(false);
  const [skipHabit, setSkipHabit] = useState<Habit | null>(null);
  const [filter, setFilter] = useState<Filter>('all');

  const habits = useMemo(
    () => (filter === 'all' ? allHabits : allHabits.filter((h) => h.category === filter)),
    [allHabits, filter]
  );

  const today = todayISO();
  const doneToday = allHabits.filter((h) => isPeriodComplete(h, today)).length;
  const ratio = allHabits.length ? doneToday / allHabits.length : 0;

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="title">Habits</Text>
          <Text variant="body" color="textMuted">
            {allHabits.length ? `${doneToday} of ${allHabits.length} today` : 'Build your rhythm'}
          </Text>
        </View>
        <Pressable
          onPress={() => setComposerOpen(true)}
          style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
        >
          <Ionicons name="add" size={24} color={theme.colors.onPrimary} />
        </Pressable>
      </View>

      <GraceBanner />

      {allHabits.length > 0 && (
        <Card padding={20} style={styles.summary}>
          <ProgressRing
            progress={ratio}
            size={84}
            label={`${doneToday}/${allHabits.length}`}
            caption="today"
          />
          <View style={styles.summaryText}>
            <Text variant="heading">
              {ratio >= 1 ? 'Beautifully done.' : ratio > 0 ? 'In motion.' : 'A fresh start.'}
            </Text>
            <Text variant="body" color="textMuted">
              {ratio >= 1
                ? 'Every habit honoured today.'
                : 'Small, repeatable actions compound. Tap a habit to open it.'}
            </Text>
          </View>
        </Card>
      )}

      {allHabits.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
          {HABIT_CATEGORIES.map((c) => (
            <Chip
              key={c.id}
              label={c.label}
              icon={c.icon as keyof typeof Ionicons.glyphMap}
              tone={c.color}
              selected={filter === c.id}
              onPress={() => setFilter(c.id)}
            />
          ))}
          {customCats.map((c) => (
            <Chip
              key={c.id}
              label={c.label}
              icon={c.icon as keyof typeof Ionicons.glyphMap}
              tone={c.color}
              selected={filter === c.id}
              onPress={() => setFilter(c.id as any)}
            />
          ))}
        </ScrollView>
      )}

      {allHabits.length === 0 ? (
        <EmptyState
          icon="repeat-outline"
          title="No habits yet"
          message="Choose one small thing you’d like to do consistently. Start with just one."
          actionLabel="Create a habit"
          onAction={() => setComposerOpen(true)}
        />
      ) : (
        <View style={styles.list}>
          {habits.map((habit) => (
            <HabitCard
              key={habit.id}
              habit={habit}
              onToggleToday={() => {
                animateLayout();
                toggleToday(habit.id);
              }}
              onPress={() => navigation.navigate('HabitDetail', { habitId: habit.id })}
              onLongPress={() => setSkipHabit(habit)}
            />
          ))}
        </View>
      )}

      <HabitComposer visible={composerOpen} onClose={() => setComposerOpen(false)} />
      <HabitSkipSheet habit={skipHabit} date={todayISO()} onClose={() => setSkipHabit(null)} />
    </Screen>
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
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 18, marginBottom: 16 },
  summaryText: { flex: 1, gap: 4 },
  filterRow: { gap: 8, paddingBottom: 4, marginBottom: 4 },
  list: { gap: 12, marginTop: 12 },
});
