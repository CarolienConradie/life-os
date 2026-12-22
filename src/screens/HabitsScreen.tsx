import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { Pressable } from '@/components/Pressable';
import { ProgressRing } from '@/components/ProgressRing';
import { Screen } from '@/components/Screen';
import { SkeletonList } from '@/components/Skeleton';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import {
  ArchivedHabitsSheet,
  GraceBanner,
  HabitCard,
  HabitCategoryFilter,
  HabitComposer,
  HabitPauseSheet,
  HabitReorderList,
  HabitSkipSheet,
  QuitHabitCard,
} from '@/features';
import { useLinger } from '@/hooks/useLinger';
import { useScrollAnchor } from '@/hooks/useScrollAnchor';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { selectActiveHabits, selectArchivedHabits, useHabitsStore } from '@/store/habitsStore';
import { useToday } from '@/store/todayStore';
import { logTap } from '@/store/usageLog';
import type { Habit, HabitCategory } from '@/types';
import {
  addDays,
  animateLayout,
  compareHabitsForDay,
  dayCount,
  dayOfMonth,
  formatDate,
  HABIT_DAY_PARTS,
  habitDayPart,
  habitsForDay,
  pauseAround,
  pauseLabel,
  shortWeekday,
  todayISO,
} from '@/utils';

type Nav = NativeStackNavigationProp<AppStackParamList>;
type Filter = HabitCategory | 'all';

const DAY_COUNT = 14;

function useDayStrip() {
  const today = todayISO();
  return useMemo(
    () => Array.from({ length: DAY_COUNT }, (_, i) => addDays(today, i - DAY_COUNT + 1)),
    [today],
  );
}

export function HabitsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const allHabits = useHabitsStore(selectActiveHabits);
  const loaded = useHabitsStore((s) => s.loaded);
  const increment = useHabitsStore((s) => s.increment);
  const decrement = useHabitsStore((s) => s.decrement);
  const clearSkip = useHabitsStore((s) => s.clearSkip);
  const logSlip = useHabitsStore((s) => s.logSlip);
  const removeSlip = useHabitsStore((s) => s.removeSlip);
  const [composerOpen, setComposerOpen] = useState(false);
  const [skipHabit, setSkipHabit] = useState<Habit | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [showNotDue, setShowNotDue] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [showPaused, setShowPaused] = useState(false);
  const [showEnded, setShowEnded] = useState(false);
  const [pausingAll, setPausingAll] = useState(false);
  const pauseAll = useHabitsStore((s) => s.pauseAll);
  const resumeAll = useHabitsStore((s) => s.resumeAll);
  const reorder = useHabitsStore((s) => s.reorder);
  const archivedCount = useHabitsStore(selectArchivedHabits).length;
  const dayStripRef = useRef<ScrollView>(null);
  const days = useDayStrip();
  // Logging a habit re-sorts the list (done/skipped rows sink to the bottom).
  // Hold the page where it was so the user isn't dumped at the end of the list.
  const { preserveScroll, anchorProps } = useScrollAnchor();
  // ...and hold the *row* where it was for a beat, so the stepper's check has
  // somewhere to land. Without this the mutation re-sorts on the same frame as
  // the tap and the row is gone before the animation reads as completion.
  const { linger, hold } = useLinger();

  // Subscribe to the calendar day so the screen re-renders at midnight rollover.
  const today = useToday();
  const isViewingToday = selectedDate === today;

  // One answer to "what is mine to do on this day", shared with the Dashboard
  // and Up next (`habitsForDay`). A habit not scheduled today stays loggable,
  // folded away beneath the day's own list rather than leading it.
  const day = useMemo(() => habitsForDay(allHabits, selectedDate), [allHabits, selectedDate]);
  const byDay = (list: Habit[]) =>
    list
      .filter((h) => filter === 'all' || h.category === filter)
      .sort((a, b) => compareHabitsForDay(a, b, selectedDate, linger));
  const habits = byDay(day.due);
  const notDue = byDay(day.notDue);
  const paused = byDay(day.paused);
  const quitting = byDay(day.quit);
  const ended = byDay(day.ended);
  // Every active habit paused on the day: a holiday, said once at the top.
  const allPaused = day.paused.length > 0 && day.due.length === 0 && day.notDue.length === 0;
  const holiday = allPaused ? pauseAround(day.paused[0]!, selectedDate) : null;

  // The row moves when the hold expires, not when it was tapped — so the
  // reorder is what gets animated, rather than an already-settled list.
  useEffect(() => {
    if (linger.size === 0) return;
    return () => {
      animateLayout();
      preserveScroll();
    };
  }, [linger, preserveScroll]);

  // Skips leave both halves of the count and are named beside it — the same
  // rule and the same numbers as the Dashboard, because it is the same call.
  const count = dayCount(day);
  const ratio = count.of ? count.done / count.of : 0;
  const skippedNote = count.skipped ? ` · ${count.skipped} skipped` : '';

  const renderCard = (habit: Habit) => (
    <HabitCard
      key={habit.id}
      habit={habit}
      date={selectedDate}
      onIncrement={() => {
        // No animateLayout here: the mutation lands at once so the
        // control animates immediately, and `hold` keeps the row in
        // place until it has.
        hold(habit.id);
        logTap('habit.tick');
        void increment(habit.id, selectedDate);
      }}
      onDecrement={() => {
        hold(habit.id);
        void decrement(habit.id, selectedDate);
      }}
      onClearSkip={() => {
        hold(habit.id);
        void clearSkip(habit.id, selectedDate);
      }}
      onPress={() => navigation.navigate('HabitDetail', { habitId: habit.id })}
      onLongPress={() => setSkipHabit(habit)}
    />
  );

  return (
    <Screen scroll {...anchorProps}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="title">Habits</Text>
          <Text variant="body" color="textMuted">
            {allHabits.length === 0
              ? 'Build your rhythm'
              : day.due.length === 0
                ? `Nothing due ${isViewingToday ? 'today' : 'that day'}`
                : `${count.done} of ${count.of} ${isViewingToday ? 'today' : 'done'}${skippedNote}`}
          </Text>
        </View>
        <Pressable
          onPress={() => setComposerOpen(true)}
          style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
          accessibilityRole="button"
          accessibilityLabel="Create habit"
        >
          <Ionicons name="add" size={24} color={theme.colors.onPrimary} />
        </Pressable>
      </View>

      {/* Day selector strip */}
      <ScrollView
        ref={dayStripRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        contentContainerStyle={styles.dayStrip}
        onContentSizeChange={() => dayStripRef.current?.scrollToEnd({ animated: false })}
      >
        {days.map((d) => {
          const active = d === selectedDate;
          const isT = d === today;
          // The strip's dots read the same count as the header: a day whose
          // due habits were all done, or some of them. Not-due habits and skips
          // are out of both halves.
          const c = dayCount(habitsForDay(allHabits, d));
          const allDone = c.of > 0 && c.done === c.of;
          const someDone = c.done > 0 && !allDone;
          return (
            <Pressable
              key={d}
              onPress={() => setSelectedDate(d)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              aria-selected={active}
              accessibilityLabel={`${isT ? 'Today, ' : ''}${formatDate(d)}${
                c.of > 0 ? `, ${c.done} of ${c.of} done` : ''
              }`}
              style={[styles.dayCell, active && { backgroundColor: theme.colors.primary }]}
            >
              <Text
                variant="caption"
                style={{
                  color: active ? theme.colors.onPrimary : theme.colors.textMuted,
                  fontWeight: '600',
                  fontSize: 11,
                }}
              >
                {shortWeekday(d).slice(0, 2)}
              </Text>
              <Text
                variant="bodyStrong"
                style={{
                  color: active
                    ? theme.colors.onPrimary
                    : isT
                      ? theme.colors.text
                      : theme.colors.textSecondary,
                  fontSize: 16,
                }}
              >
                {dayOfMonth(d)}
              </Text>
              <View
                style={[
                  styles.dayDot,
                  {
                    backgroundColor: active
                      ? theme.colors.onPrimary
                      : allDone
                        ? theme.colors.success
                        : someDone
                          ? theme.colors.primary
                          : 'transparent',
                  },
                ]}
              />
            </Pressable>
          );
        })}
      </ScrollView>

      {!isViewingToday && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setSelectedDate(today)}
          style={[styles.todayPill, { backgroundColor: theme.colors.backgroundDim }]}
        >
          <Ionicons name="today-outline" size={14} color={theme.colors.primary} />
          <Text variant="caption" style={{ color: theme.colors.primary, fontWeight: '600' }}>
            Back to today
          </Text>
        </Pressable>
      )}

      <GraceBanner />

      {holiday && (
        <Card padding={14} style={[styles.holiday, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="pause-circle-outline" size={18} color={theme.colors.accentDeep} />
          <Text variant="caption" color="accentDeep" style={{ flex: 1 }}>
            {`All habits ${pauseLabel(holiday, formatDate).replace(/^Paused/, 'paused')}.`}
          </Text>
          {isViewingToday && (
            <Pressable
              onPress={() => void resumeAll()}
              accessibilityRole="button"
              hitSlop={theme.interaction.hitSlop}
            >
              <Text variant="caption" color="accentDeep" style={{ fontWeight: '700' }}>
                Resume all
              </Text>
            </Pressable>
          )}
        </Card>
      )}

      {day.due.length > 0 && (
        <Card padding={20} style={styles.summary}>
          <ProgressRing
            progress={ratio}
            size={84}
            label={`${count.done}/${count.of}`}
            caption={isViewingToday ? 'today' : shortWeekday(selectedDate)}
          />
          <View style={styles.summaryText}>
            <Text variant="heading">
              {ratio >= 1 ? 'Beautifully done.' : ratio > 0 ? 'In motion.' : 'A fresh start.'}
            </Text>
            <Text variant="body" color="textMuted">
              {ratio >= 1
                ? isViewingToday
                  ? 'Every habit honoured today.'
                  : 'Every habit honoured that day.'
                : 'Small, repeatable actions compound. Tap a habit to open it.'}
              {count.skipped > 0 ? ` ${count.skipped} set aside.` : ''}
            </Text>
          </View>
        </Card>
      )}

      {allHabits.length > 0 && (
        <View style={styles.toolbar}>
          <View style={styles.toolbarFilter}>
            <HabitCategoryFilter
              habits={allHabits}
              value={filter}
              onChange={(id) => setFilter(id as Filter)}
            />
          </View>
          {allHabits.length > 1 && (
            <Pressable
              onPress={() => {
                animateLayout();
                setReordering((v) => !v);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: reordering }}
              aria-pressed={reordering}
              style={[
                styles.reorderButton,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: reordering ? theme.colors.primary : theme.colors.surface,
                },
              ]}
            >
              <Ionicons
                name={reordering ? 'checkmark' : 'swap-vertical'}
                size={16}
                color={reordering ? theme.colors.onPrimary : theme.colors.textMuted}
              />
              <Text
                variant="bodyStrong"
                style={{ color: reordering ? theme.colors.onPrimary : theme.colors.text }}
              >
                {reordering ? 'Done' : 'Reorder'}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      {allHabits.length === 0 && !loaded ? (
        // "No habits yet" is the wrong thing to read while they are loading.
        <SkeletonList count={3} />
      ) : allHabits.length === 0 ? (
        <EmptyState
          icon="repeat-outline"
          title="No habits yet"
          message="Choose one small thing you'd like to do consistently. Start with just one."
          actionLabel="Create a habit"
          onAction={() => setComposerOpen(true)}
        />
      ) : reordering ? (
        <HabitReorderList habits={allHabits} onReorder={(ids) => void reorder(ids)} />
      ) : (
        <View style={styles.list}>
          {sectionsOf(habits).map(({ part, label, items }, i, all) => (
            <View key={part} style={styles.section}>
              {/* Headers only when the day has more than one part to it. */}
              {all.length > 1 && (
                <Text
                  variant="label"
                  color="textMuted"
                  style={i > 0 ? styles.sectionHeader : undefined}
                >
                  {label}
                </Text>
              )}
              {items.map(renderCard)}
            </View>
          ))}
          {habits.length === 0 && notDue.length > 0 && (
            <Text variant="body" color="textMuted">
              Nothing scheduled {isViewingToday ? 'today' : 'that day'}.
            </Text>
          )}
          {/* Habits not scheduled this day: still loggable — a walk on an off
              day is still a walk — but folded away, and out of the count. */}
          {notDue.length > 0 && (
            <Pressable
              onPress={() => {
                animateLayout();
                setShowNotDue((v) => !v);
              }}
              accessibilityRole="button"
              accessibilityState={{ expanded: showNotDue }}
              aria-expanded={showNotDue}
              style={styles.notDueToggle}
            >
              <Text variant="caption" color="textMuted">
                {`Not ${isViewingToday ? 'today' : 'due that day'} (${notDue.length})`}
              </Text>
              <Ionicons
                name={showNotDue ? 'chevron-up' : 'chevron-down'}
                size={14}
                color={theme.colors.textMuted}
              />
            </Pressable>
          )}
          {showNotDue && notDue.map(renderCard)}
          {/* Paused habits: off the schedule and out of the count, but still
              here to log or resume — a pause is not an archive. */}
          {paused.length > 0 && !allPaused && (
            <Pressable
              onPress={() => {
                animateLayout();
                setShowPaused((v) => !v);
              }}
              accessibilityRole="button"
              accessibilityState={{ expanded: showPaused }}
              aria-expanded={showPaused}
              style={styles.notDueToggle}
            >
              <Ionicons name="pause-circle-outline" size={14} color={theme.colors.textMuted} />
              <Text variant="caption" color="textMuted">
                {`Paused (${paused.length})`}
              </Text>
              <Ionicons
                name={showPaused ? 'chevron-up' : 'chevron-down'}
                size={14}
                color={theme.colors.textMuted}
              />
            </Pressable>
          )}
          {(showPaused || allPaused) && paused.map(renderCard)}
          {/* Challenges past their last day: owed nothing, kept for their
              result — and to carry on with, from the habit itself. */}
          {ended.length > 0 && (
            <Pressable
              onPress={() => {
                animateLayout();
                setShowEnded((v) => !v);
              }}
              accessibilityRole="button"
              accessibilityState={{ expanded: showEnded }}
              aria-expanded={showEnded}
              style={styles.notDueToggle}
            >
              <Ionicons name="flag-outline" size={14} color={theme.colors.textMuted} />
              <Text variant="caption" color="textMuted">
                {`Finished challenges (${ended.length})`}
              </Text>
              <Ionicons
                name={showEnded ? 'chevron-up' : 'chevron-down'}
                size={14}
                color={theme.colors.textMuted}
              />
            </Pressable>
          )}
          {showEnded &&
            ended.map((habit) =>
              habit.kind === 'quit' ? (
                <QuitHabitCard
                  key={habit.id}
                  habit={habit}
                  date={selectedDate}
                  onLogSlip={() => void logSlip(habit.id, selectedDate)}
                  onRemoveSlip={() => void removeSlip(habit.id, selectedDate)}
                  onPress={() => navigation.navigate('HabitDetail', { habitId: habit.id })}
                />
              ) : (
                renderCard(habit)
              ),
            )}
          {/* Habits being broken: their own section, because nothing in the
              list above — the count, the ring, "done" — means the same for them. */}
          {quitting.length > 0 && (
            <View style={styles.section}>
              <Text variant="label" color="textMuted" style={styles.sectionHeader}>
                Quitting
              </Text>
              {quitting.map((habit) => (
                <QuitHabitCard
                  key={habit.id}
                  habit={habit}
                  date={selectedDate}
                  onLogSlip={() => void logSlip(habit.id, selectedDate)}
                  onRemoveSlip={() => void removeSlip(habit.id, selectedDate)}
                  onPress={() => navigation.navigate('HabitDetail', { habitId: habit.id })}
                />
              ))}
            </View>
          )}
        </View>
      )}

      {/* Quiet, at the foot: a holiday is one decision, not a fortnight of skips. */}
      {allHabits.length > 0 && !reordering && !allPaused && (
        <Pressable
          onPress={() => setPausingAll(true)}
          accessibilityRole="button"
          style={styles.archivedRow}
        >
          <Ionicons name="airplane-outline" size={14} color={theme.colors.textMuted} />
          <Text variant="caption" color="textMuted">
            Going away? Pause all habits
          </Text>
        </Pressable>
      )}

      {/* Quiet, at the foot: a way back to habits set down, not a second list. */}
      {archivedCount > 0 && !reordering && (
        <Pressable
          onPress={() => setArchiveOpen(true)}
          accessibilityRole="button"
          style={styles.archivedRow}
        >
          <Ionicons name="archive-outline" size={14} color={theme.colors.textMuted} />
          <Text variant="caption" color="textMuted">
            Archived ({archivedCount})
          </Text>
        </Pressable>
      )}

      <HabitComposer visible={composerOpen} onClose={() => setComposerOpen(false)} />
      <HabitPauseSheet
        visible={pausingAll}
        title="Pause all habits"
        onClose={() => setPausingAll(false)}
        onConfirm={(from, until, reason) => void pauseAll(from, until, reason)}
      />
      <ArchivedHabitsSheet
        visible={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        onOpen={(habit) => {
          setArchiveOpen(false);
          navigation.navigate('HabitDetail', { habitId: habit.id });
        }}
      />
      <HabitSkipSheet
        habit={skipHabit}
        date={selectedDate}
        onClose={() => {
          preserveScroll();
          setSkipHabit(null);
        }}
      />
    </Screen>
  );
}

/** A day's habits, already in order, grouped by part of the day — morning,
 *  afternoon, evening, anytime — keeping the order within each. Empty parts
 *  drop out. */
function sectionsOf(habits: Habit[]) {
  return HABIT_DAY_PARTS.map(({ id, label }) => ({
    part: id,
    label,
    items: habits.filter((h) => habitDayPart(h) === id),
  })).filter((s) => s.items.length > 0);
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    marginBottom: spacing.lg,
  },
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // `flexGrow` + `space-between` let the strip fill the column on a wide screen
  // — 14 fixed 44px cells left a visible gap on the right while every card
  // beneath spanned the full width. On a phone the days overflow, `flexGrow`
  // does nothing, and it scrolls as before.
  dayStrip: {
    gap: spacing.xs,
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingBottom: spacing.xs,
    marginBottom: spacing.md,
  },
  dayCell: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    paddingVertical: spacing.sm,
    borderRadius: radius.xl,
    gap: spacing['2xs'],
  },
  dayDot: { width: 5, height: 5, borderRadius: 3 },
  todayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing['xs+'],
    borderRadius: radius.full,
    marginBottom: spacing.md,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xl,
    marginBottom: spacing.lg,
  },
  summaryText: { flex: 1, gap: spacing.xs },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  toolbarFilter: { flex: 1, minWidth: 0 },
  reorderButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  section: { gap: spacing.md },
  holiday: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  sectionHeader: { marginTop: spacing.sm },
  list: { gap: spacing.md, marginTop: spacing.md },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    marginTop: spacing.lg,
  },
  notDueToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
});
