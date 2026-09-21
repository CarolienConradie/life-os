import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import { useTasksStore } from '@/store/tasksStore';
import { relativeDay } from '@/utils';
import { logForDate } from '@/utils/recurrence';

interface TaskSkipSheetProps {
  task: TaskOccurrence | null;
  onClose: () => void;
}

import { radius, spacing } from '@/constants/theme';
import type { TaskOccurrence } from '@/utils/recurrence';

/**
 * Action sheet for a single occurrence of a recurring task.
 * Lets the user: Complete, Skip, or Clear.
 *
 * There is deliberately one skip, not two. Habits split theirs into "excused"
 * and "owned miss" because a habit has a streak for that choice to protect;
 * a task has none, so the split asked the user to grade themselves against a
 * number that does not exist. A deliberate skip is logged as `skipped`;
 * `missed` is still a real status, but only the store writes it — for an
 * occurrence that simply passed unlogged.
 */
export function TaskSkipSheet({ task: occurrence, onClose }: TaskSkipSheetProps) {
  const theme = useTheme();
  const logOccurrence = useTasksStore((s) => s.logOccurrence);
  const [note, setNote] = useState('');

  if (!occurrence) return null;
  const { task: t, date: d } = occurrence;

  const existingLog = logForDate(t, d);
  const isDone = existingLog?.status === 'completed';
  const isSkipped = existingLog?.status === 'skipped' || existingLog?.status === 'missed';

  async function handleComplete() {
    await logOccurrence(t.id, d, 'completed', note.trim() || undefined);
    onClose();
  }

  async function handleSkip() {
    await logOccurrence(t.id, d, 'skipped', note.trim() || undefined);
    onClose();
  }

  async function handleClear() {
    const store = useTasksStore.getState();
    const task = store.tasks.find((s) => s.id === t.id);
    if (!task) return;
    const nextLog = (task.completionLog ?? []).filter((e) => e.date !== d);
    const { isRecurring: isRec, nextOccurrence: nextOcc } = await import('@/utils/recurrence');
    if (isRec(task.recurrence) && task.dueDate) {
      let cursor = d;
      let guard = 0;
      while (guard < 60) {
        const logged = nextLog.find((e) => e.date === cursor);
        if (!logged) break;
        cursor = nextOcc(cursor, task.recurrence, task.recurrenceDays);
        guard++;
      }
      await store.update(task.id, { completionLog: nextLog, dueDate: cursor });
    } else {
      await store.update(task.id, { completionLog: nextLog });
    }
    onClose();
  }

  return (
    <SheetOrModal visible={!!occurrence} onClose={onClose} title={t.title} scroll>
      <View style={styles.body}>
        <Text variant="caption" color="textMuted" style={styles.hint}>
          {relativeDay(d)} — how was it?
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
          subtitle="Not this time — roll it forward"
          // A previously auto-logged miss reads as skipped here: to the user
          // this occurrence is simply "not done", and there is no second state
          // for them to move it to.
          active={isSkipped}
          onPress={handleSkip}
        />

        <Text variant="label" color="textMuted" style={styles.noteLabel}>
          Note (optional)
        </Text>
        <Input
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
  clearBtn: { marginTop: spacing.xs },
});
