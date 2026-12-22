import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import type { Task } from '@/types';
import { dayInWords, midSentence, pastDay, relativeDay } from '@/utils';

import { planSuggestions } from './planSuggestions';

interface PlanDaySheetProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Choosing what today holds (migration 0065), from what was planned before and
 * not done, what's due soon, what was captured with no date, and what's
 * parked. A tap plans it for today; another takes it off. Due dates stay as
 * they are — a plan is not a deadline.
 *
 * "Today" used to be only "due today", so putting something on the day meant
 * moving its due date: the list came right by making the deadline wrong.
 *
 * The groups are taken as the sheet opens, so a row stays where it is when
 * tapped rather than jumping to "On today's plan" under the finger.
 */
export function PlanDaySheet({ visible, onClose }: PlanDaySheetProps) {
  const theme = useTheme();
  const today = useToday();
  const tasks = useTasksStore((s) => s.tasks);
  const planFor = useTasksStore((s) => s.planFor);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => planSuggestions(tasks, today), [visible, today]);
  const live = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  const sections: { key: string; title: string; data: Task[]; meta: (t: Task) => string }[] = [
    { key: 'planned', title: 'On today’s plan', data: groups.planned, meta: dueMeta },
    {
      key: 'before',
      title: 'Planned before, not done',
      data: groups.fromBefore,
      meta: (t: Task) => `Planned ${midSentence(pastDay(t.plannedOn!))}`,
    },
    { key: 'soon', title: 'Due soon', data: groups.dueSoon, meta: dueMeta },
    { key: 'anytime', title: 'Anytime', data: groups.anytime, meta: () => 'No date' },
    { key: 'someday', title: 'Someday', data: groups.someday, meta: () => 'Parked' },
  ].filter((s) => s.data.length > 0);

  return (
    <SheetOrModal
      visible={visible}
      onClose={onClose}
      title="Plan today"
      scroll
      footer={<Button label="Done" onPress={onClose} />}
    >
      <View style={styles.body}>
        <Text variant="caption" color="textMuted">
          What you’re doing today, from what’s waiting. Due dates stay as they are.
        </Text>
        {sections.length === 0 && (
          <Text variant="body" color="textMuted" style={styles.empty}>
            Nothing waiting to be planned. What’s due is already on today’s list.
          </Text>
        )}
        {sections.map((section) => (
          <View key={section.key} style={styles.section}>
            <Text variant="label" color="textMuted">
              {section.title}
            </Text>
            {section.data.map((t) => {
              const current = live.get(t.id) ?? t;
              const planned = current.plannedOn === today && !current.completed;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => void planFor([t.id], planned ? undefined : today)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: planned }}
                  aria-pressed={planned}
                  accessibilityLabel={`${t.title}, ${section.meta(t)}${planned ? ', planned for today' : ''}`}
                  style={({ pressed }) => [
                    styles.row,
                    {
                      borderColor: planned ? theme.colors.accent : theme.colors.border,
                      backgroundColor: planned ? theme.colors.accentSoft : theme.colors.surface,
                    },
                    pressed && { opacity: theme.interaction.pressedOpacity },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text variant="body" numberOfLines={2}>
                      {t.title}
                    </Text>
                    <Text variant="caption" color="textMuted">
                      {section.meta(t)}
                    </Text>
                  </View>
                  <View style={styles.toggle}>
                    <Ionicons
                      name={planned ? 'checkmark-circle' : 'sunny-outline'}
                      size={18}
                      color={planned ? theme.colors.accentDeep : theme.colors.textMuted}
                    />
                    <Text
                      variant="caption"
                      style={{
                        color: planned ? theme.colors.accentDeep : theme.colors.textMuted,
                        fontWeight: '600',
                      }}
                    >
                      Today
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </SheetOrModal>
  );
}

/** "Due Thursday", or "No date". */
function dueMeta(t: Task): string {
  if (!t.dueDate) return 'No date';
  const r = relativeDay(t.dueDate);
  return r === 'Today' || r === 'Tomorrow'
    ? `Due ${r.toLowerCase()}`
    : `Due ${dayInWords(t.dueDate)}`;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.lg },
  empty: { paddingVertical: spacing.md },
  section: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
  },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
