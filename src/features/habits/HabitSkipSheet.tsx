import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Input } from '@/components/Input';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useGraceStreak } from '@/hooks/useGraceStreak';
import { useTheme } from '@/hooks/useTheme';
import { useHabitsStore } from '@/store/habitsStore';
import type { Habit, HabitSkipReason } from '@/types';
import { completionsOn, formatDate, isPeriodComplete, skipOn, todayISO } from '@/utils';

/**
 * The reasons on offer, in the order a person reaches for them.
 *
 * Optional, and never preselected: a default reason would be the one the app
 * chose, recorded as though the person had. "Forgot" and "Chose not to" sit
 * next to each other on purpose — they are the pair the skip record most
 * needs to tell apart, and the one a free-text note never could.
 */
const REASONS: { value: HabitSkipReason; label: string }[] = [
  { value: 'ill', label: 'Ill' },
  { value: 'travelling', label: 'Travelling' },
  { value: 'no_time', label: 'No time' },
  { value: 'forgot', label: 'Forgot' },
  { value: 'chose_not_to', label: 'Chose not to' },
  { value: 'other', label: 'Other' },
];

interface HabitSkipSheetProps {
  habit: Habit | null;
  date: string;
  onClose: () => void;
}

/**
 * Small action sheet that lets the user log today's habit outcome with more
 * nuance than a single toggle:
 *   - Complete
 *   - Skip today (keep streak) — with an optional note
 *   - Skip today (miss) — same
 *   - Clear (undo any skip)
 */
export function HabitSkipSheet({ habit, date, onClose }: HabitSkipSheetProps) {
  const theme = useTheme();
  const fillDate = useHabitsStore((s) => s.fillDate);
  const decrement = useHabitsStore((s) => s.decrement);
  const clearDate = useHabitsStore((s) => s.clearDate);
  const logSkip = useHabitsStore((s) => s.logSkip);
  const streakOf = useGraceStreak();

  const [note, setNote] = useState('');
  const [reason, setReason] = useState<HabitSkipReason | undefined>(undefined);

  useEffect(() => {
    if (!habit) return;
    const existing = habit.skips?.find((s) => s.date === date);
    setNote(existing?.note ?? '');
    setReason(existing?.reason);
  }, [habit, date]);

  if (!habit) return null;

  const currentSkip = skipOn(habit, date);
  const isDone = isPeriodComplete(habit, date);
  // "Keep streak" is only meaningful when there's a run to protect — a habit
  // with no active streak can only be skipped as a miss.
  const streak = streakOf(habit);

  // Everything here acts on `date`, the day the sheet was opened for. It used
  // to complete and clear *today* whatever day was showing, so marking last
  // Tuesday done from the day strip ticked today instead.
  const isToday = date === todayISO();
  const theDay = isToday ? 'today' : formatDate(date);

  async function markComplete() {
    if (!habit || isDone) return onClose();
    // Done fills the day to its target — eight glasses, not one more — and
    // clears any skip, so the two cannot coexist.
    await fillDate(habit.id, date);
    onClose();
  }

  // Taking one off a multi-count habit was long-press only, with no route for
  // a keyboard or a screen reader. This sheet is reachable by both.
  const count = completionsOn(habit, date);
  const target = Math.max(1, habit.targetPerPeriod);

  async function takeOneOff() {
    if (!habit) return;
    await decrement(habit.id, date);
    onClose();
  }

  async function markSkip(keepStreak: boolean) {
    if (!habit) return;
    await logSkip(habit.id, date, keepStreak, note.trim() || undefined, reason);
    onClose();
  }

  async function clearAll() {
    if (!habit) return;
    await clearDate(habit.id, date);
    onClose();
  }

  return (
    <SheetOrModal visible={!!habit} onClose={onClose} title={habit.name} scroll>
      <View style={styles.body}>
        <Text variant="caption" color="textMuted" style={styles.hint}>
          What happened {isToday ? 'today' : `on ${theDay}`}? Skipping logs the day so your history
          stays honest.
        </Text>

        <ActionRow
          icon="checkmark-circle"
          iconColor={theme.colors.success}
          title="Complete"
          subtitle={isToday ? 'Mark today done' : `Mark ${theDay} done`}
          active={isDone && !currentSkip}
          onPress={markComplete}
        />

        {target > 1 && count > 0 && (
          <ActionRow
            icon="remove-circle-outline"
            iconColor={theme.colors.textMuted}
            title="Take one off"
            subtitle={`${count} of ${target} so far`}
            active={false}
            onPress={takeOneOff}
          />
        )}

        {streak > 0 && (
          <ActionRow
            icon="pause-circle-outline"
            iconColor={theme.colors.accent}
            title={`Skip ${theDay} · keep streak`}
            subtitle="An excused rest — sick, travel, a planned pause"
            active={currentSkip === 'excused'}
            onPress={() => markSkip(true)}
          />
        )}

        <ActionRow
          icon="close-circle-outline"
          iconColor={theme.colors.danger}
          title={`Skip ${theDay} · miss`}
          // "Own it" put a moral frame on a checkbox. The rest of the app is
          // deliberately non-judgemental ("consistency over perfection",
          // "small steps, gently"), and this was the one line that scolded.
          // State the consequence; let the user draw their own conclusion.
          subtitle={isToday ? 'Streak starts again tomorrow' : 'The streak breaks at this day'}
          active={currentSkip === 'miss'}
          onPress={() => markSkip(false)}
        />

        {/* Chosen before the skip itself, and carried by whichever skip is
            tapped. Tapping a selected reason again clears it: no reason is a
            legitimate answer, and the only one the old skip record had. */}
        <Text variant="label" color="textMuted" style={styles.noteLabel}>
          Why? (optional)
        </Text>
        <View style={styles.reasons}>
          {REASONS.map((r) => (
            <Chip
              key={r.value}
              label={r.label}
              selected={reason === r.value}
              onPress={() => setReason(reason === r.value ? undefined : r.value)}
            />
          ))}
        </View>

        <Text variant="label" color="textMuted" style={styles.noteLabel}>
          Note (optional)
        </Text>
        <Input
          value={note}
          onChangeText={setNote}
          placeholder="e.g. Sick, travel day, deep rest"
          multiline
        />

        {(currentSkip || isDone) && (
          <Button
            label={isToday ? 'Clear today' : `Clear ${theDay}`}
            variant="ghost"
            icon="refresh-outline"
            onPress={clearAll}
            style={styles.clearBtn}
          />
        )}
      </View>
    </SheetOrModal>
  );
}

function ActionRow({
  icon,
  iconColor,
  title,
  subtitle,
  active,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  title: string;
  subtitle: string;
  active: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.row,
        {
          borderColor: active ? iconColor : theme.colors.border,
          backgroundColor: active ? iconColor + '18' : theme.colors.surface,
        },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: iconColor + '22' }]}>
        <Ionicons name={icon} size={20} color={iconColor} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" color="textMuted">
          {subtitle}
        </Text>
      </View>
      {active && <Ionicons name="checkmark" size={18} color={iconColor} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.md },
  hint: { marginTop: -4, marginBottom: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    padding: spacing['md+'],
    borderRadius: radius.md,
    borderWidth: 1,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteLabel: { marginTop: spacing.sm },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  clearBtn: { marginTop: spacing.xs },
});
