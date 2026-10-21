import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import type { ISODateString, Task } from '@/types';
import { addDays, movesLabel, relativeDay, SLIPPING_OVERDUE_DAYS, slippingTasks } from '@/utils';

import { ReviewList } from './ReviewList';

interface SlippingSheetProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * The tasks that keep moving (migration 0066): moved three times or more, or
 * overdue for over a week. Asked about calmly — plan it for today, park it, or
 * let it go — rather than left to go a little redder each day.
 *
 * The rows are taken as the sheet opens and stay put; each says what was
 * chosen, with its own undo (`ReviewList`).
 */
export function SlippingSheet({ visible, onClose }: SlippingSheetProps) {
  const today = useToday();
  const tasks = useTasksStore((s) => s.tasks);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => slippingTasks(tasks, today), [visible, today]);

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
        {rows.length === 0 ? (
          <Text variant="body" color="textMuted" style={styles.empty}>
            Nothing slipping — every task is where you left it.
          </Text>
        ) : (
          <ReviewList
            rows={rows}
            meta={(t) => slipWords(t, today)}
            choices={['plan', 'park', 'delete']}
            resetKey={visible}
          />
        )}
      </View>
    </SheetOrModal>
  );
}

/** "Moved 4× · first due Oct 2", "12d overdue", or both. */
export function slipWords(task: Task, today: ISODateString): string {
  const longOverdue =
    !!task.dueDate && task.dueDate < addDays(today, -SLIPPING_OVERDUE_DAYS)
      ? relativeDay(task.dueDate)
      : undefined;
  return [movesLabel(task), longOverdue].filter(Boolean).join(' · ');
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.md },
  empty: { paddingVertical: spacing.md },
});
