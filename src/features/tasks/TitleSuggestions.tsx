import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  type NativeSyntheticEvent,
  StyleSheet,
  type TextInputKeyPressEventData,
  View,
} from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTaskLists } from '@/hooks/useTaskLists';
import { useTheme } from '@/hooks/useTheme';
import { useTasksStore } from '@/store/tasksStore';

import { resolveList } from './taskLists';
import { type RememberedTask, rememberTasks, suggestTasks } from './taskMemory';

interface Options {
  typed: string;
  /** `typed` without its "tomorrow 9am", to look for when the whole of it
   *  finds nothing. */
  withoutDay?: string;
  /** The list already chosen; see `suggestTasks`. */
  chosen?: string;
  enabled?: boolean;
  onPick: (task: RememberedTask) => void;
}

/**
 * What to offer under a title being typed, and the keys for it: up and down to
 * choose one, Enter to take it. With none chosen Enter is left alone, so typing
 * a title and pressing it still adds the task.
 */
export function useTitleSuggestions({
  typed,
  withoutDay,
  chosen,
  enabled = true,
  onPick,
}: Options) {
  const tasks = useTasksStore((s) => s.tasks);
  const remembered = useMemo(() => rememberTasks(tasks), [tasks]);
  const items = useMemo(() => {
    if (!enabled) return [];
    const whole = suggestTasks(remembered, typed, chosen);
    return whole.length > 0 || !withoutDay ? whole : suggestTasks(remembered, withoutDay, chosen);
  }, [enabled, remembered, typed, withoutDay, chosen]);
  const [active, setActive] = useState(-1);
  useEffect(() => setActive(-1), [typed]);

  function onKeyPress(e: NativeSyntheticEvent<TextInputKeyPressEventData>) {
    if (items.length === 0) return;
    const { key } = e.nativeEvent;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      e.preventDefault();
      setActive((at) =>
        Math.max(-1, Math.min(items.length - 1, at + (key === 'ArrowDown' ? 1 : -1))),
      );
      return;
    }
    const item = items[active];
    if (key === 'Enter' && item) {
      // Taken, not submitted: the field's own Enter sees this and stands down.
      e.preventDefault();
      onPick(item);
    }
  }

  return { items, active, onKeyPress };
}

export function TitleSuggestions({
  items,
  active,
  onPick,
}: {
  items: RememberedTask[];
  active: number;
  onPick: (task: RememberedTask) => void;
}) {
  const theme = useTheme();
  const lists = useTaskLists();
  if (items.length === 0) return null;
  return (
    <View
      style={[
        styles.box,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
      ]}
    >
      {items.map((item, i) => {
        const list = resolveList(item.category, lists, theme.colors.textMuted);
        const note = item.open
          ? 'already on your list'
          : `added ${item.times === 1 ? 'once' : `${item.times} times`}`;
        return (
          <Pressable
            key={item.key}
            onPress={() => onPick(item)}
            accessibilityRole="button"
            accessibilityLabel={`Use “${item.title}”, ${list.label}, ${note}`}
            style={({ pressed }) => [
              styles.row,
              i === active && { backgroundColor: theme.colors.accentSoft },
              pressed && { opacity: theme.interaction.pressedOpacity },
            ]}
          >
            <Ionicons name="refresh-outline" size={16} color={theme.colors.textMuted} />
            <Text variant="body" numberOfLines={1} style={styles.title}>
              {item.title}
            </Text>
            <View style={[styles.dot, { backgroundColor: list.color }]} />
            <Text variant="caption" color="textMuted" numberOfLines={1}>
              {list.label} · {note}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.md,
  },
  title: { flex: 1 },
  dot: { width: 8, height: 8, borderRadius: radius.full },
});
