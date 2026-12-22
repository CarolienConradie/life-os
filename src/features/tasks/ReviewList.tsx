import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import type { Task } from '@/types';

/** What can be decided about a task here. */
export type ReviewChoice = 'plan' | 'park' | 'keep' | 'delete';

const SAID: Record<ReviewChoice, string> = {
  plan: 'Planned for today',
  park: 'Parked in Someday',
  keep: 'Kept as it is',
  delete: 'Deleted',
};

const BUTTON: Record<
  ReviewChoice,
  { icon: keyof typeof Ionicons.glyphMap; label?: string; a11y: (t: string) => string }
> = {
  plan: { icon: 'sunny-outline', label: 'Today', a11y: (t) => `Plan ${t} for today` },
  park: { icon: 'file-tray-outline', label: 'Someday', a11y: (t) => `Park ${t} in Someday` },
  keep: { icon: 'checkmark-outline', label: 'Keep', a11y: (t) => `Keep ${t} as it is` },
  delete: { icon: 'trash-outline', a11y: (t) => `Delete ${t}` },
};

interface ReviewListProps {
  /** The tasks to decide about, taken once: a row stays put when decided. */
  rows: Task[];
  /** What a row says under its title before anything is chosen. */
  meta: (task: Task) => string;
  choices: ReviewChoice[];
  /** A new value starts the list over — a sheet opened again. */
  resetKey?: unknown;
}

/**
 * Tasks to decide about, one row each: plan for today, park in Someday, keep,
 * or let go. A decided row stays where it was, says what was chosen, and has
 * its own Undo — the app's toast sits behind a sheet. Slipping and the weekly
 * review both ask this way.
 */
export function ReviewList({ rows, meta, choices, resetKey }: ReviewListProps) {
  const theme = useTheme();
  const today = useToday();
  const tasks = useTasksStore((s) => s.tasks);
  const planFor = useTasksStore((s) => s.planFor);
  const setSomeday = useTasksStore((s) => s.setSomeday);
  const remove = useTasksStore((s) => s.remove);
  const revert = useTasksStore((s) => s.revert);
  const restore = useTasksStore((s) => s.restore);
  const [chosen, setChosen] = useState<Record<string, { choice: ReviewChoice; before: Task }>>({});
  const live = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  useEffect(() => {
    setChosen({});
  }, [resetKey]);

  function choose(task: Task, choice: ReviewChoice) {
    const before = live.get(task.id) ?? task;
    setChosen((c) => ({ ...c, [task.id]: { choice, before } }));
    if (choice === 'plan') void planFor([task.id], today);
    else if (choice === 'park') void setSomeday([task.id], true);
    else if (choice === 'delete') void remove(task.id);
  }

  function undo(id: string) {
    const entry = chosen[id];
    if (!entry) return;
    setChosen(({ [id]: _, ...rest }) => rest);
    if (entry.choice === 'delete') void restore(entry.before);
    else if (entry.choice !== 'keep') void revert(entry.before);
  }

  return (
    <View style={styles.list}>
      {rows.map((t) => {
        const entry = chosen[t.id];
        return (
          <View
            key={t.id}
            style={[
              styles.row,
              { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
            ]}
          >
            <View style={styles.rowText}>
              <Text
                variant="body"
                numberOfLines={2}
                style={entry && { color: theme.colors.textMuted }}
              >
                {t.title}
              </Text>
              <Text variant="caption" color="textMuted">
                {entry ? SAID[entry.choice] : meta(t)}
              </Text>
            </View>
            {entry ? (
              <Pressable
                onPress={() => undo(t.id)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Undo: ${SAID[entry.choice]}, ${t.title}`}
              >
                <Text variant="caption" color="accentDeep" style={{ fontWeight: '700' }}>
                  Undo
                </Text>
              </Pressable>
            ) : (
              <View style={styles.choices}>
                {choices.map((c) => {
                  const b = BUTTON[c];
                  const color = c === 'delete' ? theme.colors.danger : theme.colors.textSecondary;
                  return (
                    <Pressable
                      key={c}
                      onPress={() => choose(t, c)}
                      accessibilityRole="button"
                      accessibilityLabel={b.a11y(t.title)}
                      style={({ pressed }) => [
                        styles.choice,
                        { borderColor: theme.colors.border },
                        pressed && { opacity: theme.interaction.pressedOpacity },
                      ]}
                    >
                      <Ionicons name={b.icon} size={15} color={color} />
                      {b.label && (
                        <Text variant="caption" style={{ color, fontWeight: '600' }}>
                          {b.label}
                        </Text>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 52,
  },
  rowText: { flex: 1, minWidth: 160, gap: spacing['2xs'] },
  choices: { flexDirection: 'row', gap: spacing.xs },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    minHeight: 36,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
