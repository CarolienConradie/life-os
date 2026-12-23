import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { focusRing, ringedProps } from '@/components/ringed';
import { Text } from '@/components/Text';
import { INPUT_FONT_SIZE, radius, spacing } from '@/constants/theme';
import { useTaskLists } from '@/hooks/useTaskLists';
import { useTheme } from '@/hooks/useTheme';
import { type NewTaskInput, useTasksStore } from '@/store/tasksStore';
import { logTap } from '@/store/usageLog';
import { dayInWords, haptic, parseQuickTask, type QuickField } from '@/utils';

import { captureChips } from './captureChips';
import type { RememberedTask } from './taskMemory';
import { TitleSuggestions, useTitleSuggestions } from './TitleSuggestions';

interface QuickCaptureProps {
  /** Opens the full form with what was typed, for anything the line can't say. */
  onMore?: (draft: NewTaskInput) => void;
  /** A list's page: what's typed goes into this list unless another's named. */
  listId?: string;
  placeholder?: string;
  /** The line itself, for a key to put the cursor in it (item 13). */
  inputRef?: React.RefObject<TextInput | null>;
}

/**
 * Capture in one line: type, Enter, done — and the keyboard stays up for the
 * next one.
 *
 * The line is read as it's typed (`parseQuickTask`), and each reading shows as
 * a chip under it: "Tomorrow · 9:00 AM · Work". Tap a chip and that reading is
 * dropped, its words going back into the title, so a mis-reading is never
 * saved unseen. Nothing typed about a date means no date: a thought captured at
 * night lands in Anytime rather than due today and red by morning.
 *
 * On the phone this was only reachable as an eleven-field form; the parser sat
 * behind ⌘K, on desktop alone.
 */
export function QuickCapture({ onMore, listId, placeholder, inputRef }: QuickCaptureProps) {
  const theme = useTheme();
  const add = useTasksStore((s) => s.add);
  // Lists for a `#list` (item 12): the archived ones aren't offered.
  const lists = useTaskLists();
  const categories = useMemo(() => lists.filter((l) => !l.archived), [lists]);
  const own = useRef<TextInput>(null);
  const input = inputRef ?? own;
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  // Readings turned off from their chips, for this line.
  const [ignore, setIgnore] = useState<ReadonlySet<QuickField>>(new Set());
  const [added, setAdded] = useState<string | null>(null);
  // A task added before, taken from under the line: it brings its list back.
  const [taken, setTaken] = useState<RememberedTask | null>(null);

  const parsed = useMemo(
    () => parseQuickTask(text, categories, ignore),
    [text, categories, ignore],
  );
  const chips = useMemo(() => captureChips(parsed, categories), [parsed, categories]);
  const hasText = text.trim().length > 0;
  // Only while the title is still that task's, and no other list was typed.
  const from = taken && !parsed.category && parsed.title === taken.title ? taken : null;
  const fromList = from && categories.find((c) => c.id === from.category);

  function take(past: RememberedTask) {
    // What was typed of its name is finished; a day or a time beside it stays.
    setText((t) => (t.includes(parsed.title) ? t.replace(parsed.title, past.title) : past.title));
    setTaken(past);
    input.current?.focus();
  }
  const suggested = useTitleSuggestions({
    typed: parsed.title,
    chosen: parsed.category ?? fromList?.id ?? listId ?? 'personal',
    onlyList: listId,
    enabled: hasText && !from,
    onPick: take,
  });

  function draft(): NewTaskInput {
    return {
      title: parsed.title,
      // On a list's page, into that list unless another is named.
      category: parsed.category ?? fromList?.id ?? listId ?? 'personal',
      section:
        from?.section && fromList?.sections.includes(from.section) ? from.section : undefined,
      priority: parsed.priority ?? 'none',
      recurrence: parsed.recurrence ?? 'none',
      recurrenceDays: parsed.recurrenceDays,
      recurrenceRule: parsed.recurrenceRule,
      dueDate: parsed.dueDate,
      dueTime: parsed.dueTime,
      tags: parsed.tags,
      estimateMinutes: parsed.estimateMinutes,
    };
  }

  function reset() {
    setText('');
    setIgnore(new Set());
    setTaken(null);
  }

  function submit() {
    if (!hasText) return;
    const task = draft();
    void add(task);
    logTap('task.capture.line');
    haptic.success();
    // Said where it went: a task with no date leaves today's lists for Anytime.
    setAdded(
      `Added “${task.title}” · ${task.dueDate ? capitalised(dayInWords(task.dueDate)) : 'Anytime'}`,
    );
    reset();
    input.current?.focus();
  }

  function more() {
    if (!onMore) return;
    onMore(draft());
    reset();
  }

  return (
    <View style={styles.wrap}>
      <View
        {...ringedProps}
        style={[
          styles.field,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          focused && focusRing(theme.colors.accentDeep),
        ]}
      >
        <Ionicons name="add-circle-outline" size={20} color={theme.colors.textMuted} />
        <TextInput
          ref={input}
          value={text}
          onChangeText={(t) => {
            setText(t);
            if (added) setAdded(null);
            if (!t.trim()) setIgnore(new Set());
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={submit}
          onKeyPress={(e) => {
            // Back to the list and its keys, with what was typed left there.
            if (e.nativeEvent.key === 'Escape') input.current?.blur();
            else suggested.onKeyPress(e);
          }}
          // Enter adds and keeps the keyboard up for the next one.
          blurOnSubmit={false}
          returnKeyType="done"
          placeholder={placeholder ?? 'Add a task, like “call Sam tomorrow 9am”'}
          placeholderTextColor={theme.colors.textMuted}
          accessibilityLabel="Add a task"
          accessibilityHint="Type it, with a day, a time or a #category if you like, then press return"
          style={[styles.input, { color: theme.colors.text }]}
        />
        {hasText && onMore && (
          <Pressable
            onPress={more}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="More details"
            style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}
          >
            <Ionicons name="options-outline" size={18} color={theme.colors.textMuted} />
          </Pressable>
        )}
        {hasText && (
          <Pressable
            onPress={submit}
            accessibilityRole="button"
            accessibilityLabel="Add task"
            style={({ pressed }) => [
              styles.addBtn,
              { backgroundColor: theme.colors.primary },
              pressed && { opacity: theme.interaction.pressedOpacity },
            ]}
          >
            <Ionicons name="arrow-up" size={16} color={theme.colors.onPrimary} />
          </Pressable>
        )}
      </View>

      <TitleSuggestions items={suggested.items} active={suggested.active} onPick={take} />

      {(chips.length > 0 || fromList) && (
        <View style={styles.chips}>
          {fromList && (
            <Pressable
              onPress={() => setTaken(null)}
              accessibilityRole="button"
              accessibilityLabel={`${fromList.label}. Tap to leave it out of that list`}
              style={({ pressed }) => [
                styles.chip,
                { backgroundColor: theme.colors.accentSoft },
                pressed && { opacity: theme.interaction.pressedOpacity },
              ]}
            >
              <Ionicons name="pricetag-outline" size={12} color={theme.colors.accentDeep} />
              <Text variant="caption" style={{ color: theme.colors.accentDeep, fontWeight: '600' }}>
                {fromList.label}
              </Text>
              <Ionicons name="close" size={12} color={theme.colors.accentDeep} />
            </Pressable>
          )}
          {chips.map((c) => (
            <Pressable
              key={c.field}
              onPress={() => setIgnore((prev) => new Set([...prev, c.field]))}
              accessibilityRole="button"
              accessibilityLabel={`${c.label}. Tap to keep it as words instead`}
              style={({ pressed }) => [
                styles.chip,
                { backgroundColor: theme.colors.accentSoft },
                pressed && { opacity: theme.interaction.pressedOpacity },
              ]}
            >
              <Ionicons name={c.icon} size={12} color={theme.colors.accentDeep} />
              <Text variant="caption" style={{ color: theme.colors.accentDeep, fontWeight: '600' }}>
                {c.label}
              </Text>
              <Ionicons name="close" size={12} color={theme.colors.accentDeep} />
            </Pressable>
          ))}
        </View>
      )}

      {added && !hasText && (
        <Text
          variant="caption"
          color="textMuted"
          style={styles.added}
          accessibilityLiveRegion="polite"
        >
          {added}
        </Text>
      )}
    </View>
  );
}

const capitalised = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  // 16px, not the body's 15: iOS Safari zooms the page into any field smaller
  // than that on focus, which is the opposite of a three-second capture.
  input: { flex: 1, fontSize: INPUT_FONT_SIZE, paddingVertical: spacing.md },
  iconBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, paddingHorizontal: spacing.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
  },
  added: { paddingHorizontal: spacing.xs },
});
