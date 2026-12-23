import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Input } from '@/components/Input';
import { Pressable } from '@/components/Pressable';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { SKIP_REASONS } from '@/constants/skipReasons';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useTasksStore } from '@/store/tasksStore';
import type { HabitSkipReason } from '@/types';
import { dayInWords, relativeDay } from '@/utils';
import { logForDate, type TaskOccurrence } from '@/utils/recurrence';

import { changeTasksWithUndo } from './taskUndo';

interface TaskSkipSheetProps {
  task: TaskOccurrence | null;
  onClose: () => void;
}

/**
 * Action sheet for a single occurrence of a recurring task.
 * Lets the user: Complete, Skip, or Clear.
 *
 * There is deliberately one skip, not two. Habits split theirs into "excused"
 * and "owned miss" because a habit's streak turns on that choice; a task's
 * streak never counts a skip against you (`taskStreak`), so the split only
 * asked the user to grade themselves. A deliberate skip is logged as `skipped`;
 * `missed` is still a real status, but only the store writes it, for an
 * occurrence that simply passed unlogged.
 */
export function TaskSkipSheet({ task: occurrence, onClose }: TaskSkipSheetProps) {
  const theme = useTheme();
  const logOccurrence = useTasksStore((s) => s.logOccurrence);
  const clearOccurrence = useTasksStore((s) => s.clearOccurrence);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState<HabitSkipReason | undefined>(undefined);

  // Each occurrence starts from what was recorded for it, or from nothing. The
  // sheet stays mounted between opens, so a note typed for Monday was still
  // there when Thursday's opened.
  const key = occurrence?.key;
  useEffect(() => {
    if (!occurrence) return;
    const existing = logForDate(occurrence.task, occurrence.date);
    setNote(existing?.note ?? '');
    setReason(existing?.reason);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!occurrence) return null;
  const { task: t, date: d } = occurrence;

  const existingLog = logForDate(t, d);
  const isDone = existingLog?.status === 'completed';
  const isSkipped = existingLog?.status === 'skipped' || existingLog?.status === 'missed';

  async function handleComplete() {
    await logOccurrence(t.id, d, 'completed', note.trim() || undefined);
    onClose();
  }

  // A skip can be undone from its toast, the way a habit's or a routine's can.
  async function handleSkip() {
    onClose();
    await changeTasksWithUndo([t.id], `Skipped “${t.title}” for ${dayInWords(d)}`, () =>
      logOccurrence(t.id, d, 'skipped', note.trim() || undefined, reason),
    );
  }

  // The store's clear, not a roll of its own: this one ignored the month
  // anchor, and set the due date to a cleared day even when it lay after the
  // occurrence still owed, skipping everything in between.
  async function handleClear() {
    await clearOccurrence(t.id, d);
    onClose();
  }

  return (
    <SheetOrModal visible={!!occurrence} onClose={onClose} title={t.title} scroll>
      <View style={styles.body}>
        <Text variant="caption" color="textMuted" style={styles.hint}>
          {relativeDay(d)}: how was it?
        </Text>

        <ActionRow
          icon="checkmark-circle"
          iconColor={theme.colors.success}
          title="Complete"
          subtitle="Mark this occurrence done"
          active={isDone}
          onPress={handleComplete}
        />

        <ActionRow
          icon="pause-circle-outline"
          iconColor={theme.colors.accent}
          title="Skip"
          subtitle="Not this time, roll it forward"
          // A previously auto-logged miss reads as skipped here: to the user
          // this occurrence is simply "not done", and there is no second state
          // for them to move it to.
          active={isSkipped}
          onPress={handleSkip}
        />

        {/* The closed list habits and routines share, so a task's skips can be
            counted as theirs are. Chosen before the skip and carried by it;
            tapping the chosen one again clears it: no reason is an answer. */}
        <Text variant="label" color="textMuted" style={styles.noteLabel}>
          Why? (optional)
        </Text>
        <View style={styles.reasons}>
          {SKIP_REASONS.map((r) => (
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
          accessibilityLabel="Note"
          value={note}
          onChangeText={setNote}
          placeholder="e.g. Sick, busy day, forgot"
          multiline
        />

        {(isDone || isSkipped) && (
          <Button
            label="Clear"
            variant="ghost"
            icon="refresh-outline"
            onPress={handleClear}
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
      aria-pressed={active}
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
