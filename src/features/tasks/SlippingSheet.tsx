import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import type { Task } from '@/types';
import { addDays, movesLabel, relativeDay, SLIPPING_OVERDUE_DAYS, slippingTasks } from '@/utils';

interface SlippingSheetProps {
  visible: boolean;
  onClose: () => void;
}

type Choice = 'plan' | 'park' | 'delete';

const SAID: Record<Choice, string> = {
  plan: 'Planned for today',
  park: 'Parked in Someday',
  delete: 'Deleted',
};

/**
 * The tasks that keep moving (migration 0066): moved three times or more, or
 * overdue for over a week. Asked about calmly — plan it for today, park it, or
 * let it go — rather than left to go a little redder each day.
 *
 * The rows are taken as the sheet opens and stay put; each says what was
 * chosen, with its own undo (the app's toast sits behind a sheet).
 */
export function SlippingSheet({ visible, onClose }: SlippingSheetProps) {
  const theme = useTheme();
  const today = useToday();
  const tasks = useTasksStore((s) => s.tasks);
  const planFor = useTasksStore((s) => s.planFor);
  const setSomeday = useTasksStore((s) => s.setSomeday);
  const remove = useTasksStore((s) => s.remove);
  const revert = useTasksStore((s) => s.revert);
  const restore = useTasksStore((s) => s.restore);
  const [chosen, setChosen] = useState<Record<string, { choice: Choice; before: Task }>>({});

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => slippingTasks(tasks, today), [visible, today]);
  const live = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  useEffect(() => {
    if (visible) setChosen({});
  }, [visible]);

  function choose(task: Task, choice: Choice) {
    const before = live.get(task.id) ?? task;
    setChosen((c) => ({ ...c, [task.id]: { choice, before } }));
    if (choice === 'plan') void planFor([task.id], today);
    else if (choice === 'park') void setSomeday([task.id], true);
    else void remove(task.id);
  }

  function undo(id: string) {
    const entry = chosen[id];
    if (!entry) return;
    setChosen(({ [id]: _, ...rest }) => rest);
    if (entry.choice === 'delete') void restore(entry.before);
    else void revert(entry.before);
  }

  return (
    <SheetOrModal
      visible={visible}
      onClose={onClose}
      title="Slipping"
      scroll
      footer={<Button label="Done" onPress={onClose} />}
    >
      <View style={styles.body}>
        <Text variant="caption" color="textMuted">
          These keep moving. Plan one for today, park it in Someday, or let it go.
        </Text>
        {rows.length === 0 && (
          <Text variant="body" color="textMuted" style={styles.empty}>
            Nothing slipping — every task is where you left it.
          </Text>
        )}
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
                  style={entry && { color: theme.colors.textFaint }}
                >
                  {t.title}
                </Text>
                <Text variant="caption" color="textMuted">
                  {entry ? SAID[entry.choice] : slipWords(t, today)}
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
                  <ChoiceButton
                    icon="sunny-outline"
                    label="Today"
                    a11y={`Plan ${t.title} for today`}
                    onPress={() => choose(t, 'plan')}
                  />
                  <ChoiceButton
                    icon="file-tray-outline"
                    label="Someday"
                    a11y={`Park ${t.title} in Someday`}
                    onPress={() => choose(t, 'park')}
                  />
                  <ChoiceButton
                    icon="trash-outline"
                    a11y={`Delete ${t.title}`}
                    tone={theme.colors.danger}
                    onPress={() => choose(t, 'delete')}
                  />
                </View>
              )}
            </View>
          );
        })}
      </View>
    </SheetOrModal>
  );
}

function ChoiceButton({
  icon,
  label,
  a11y,
  tone,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label?: string;
  a11y: string;
  tone?: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const color = tone ?? theme.colors.textSecondary;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [
        styles.choice,
        { borderColor: theme.colors.border },
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <Ionicons name={icon} size={15} color={color} />
      {label && (
        <Text variant="caption" style={{ color, fontWeight: '600' }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** "Moved 4× · first due Oct 2", "12d overdue", or both. */
function slipWords(task: Task, today: string): string {
  const longOverdue =
    !!task.dueDate && task.dueDate < addDays(today, -SLIPPING_OVERDUE_DAYS)
      ? relativeDay(task.dueDate)
      : undefined;
  return [movesLabel(task), longOverdue].filter(Boolean).join(' · ');
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.md },
  empty: { paddingVertical: spacing.md },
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
