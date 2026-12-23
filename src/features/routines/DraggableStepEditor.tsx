import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, TextInput, View } from 'react-native';
import {
  PanGestureHandler,
  type PanGestureHandlerGestureEvent,
  type PanGestureHandlerStateChangeEvent,
  State,
} from 'react-native-gesture-handler';

import { HabitIcon } from '@/components/HabitIcon';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { INPUT_FONT_SIZE, motion, radius, spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/hooks/useTheme';
import type { Habit, RoutineStep } from '@/types';
import { formatClock, haptic } from '@/utils';

export interface DraftStepRow {
  key: string;
  title: string;
  timeBlock?: string;
  durationMinutes?: number;
  essential?: boolean;
  /** The habit this step counts toward. */
  habit?: RoutineStep['habit'];
  note?: string;
  url?: string;
  optional?: boolean;
  days?: number[];
  emoji?: string;
}

interface DraggableStepEditorProps {
  steps: DraftStepRow[];
  onReorder: (steps: DraftStepRow[]) => void;
  onEditTitle: (key: string, title: string) => void;
  onSetTime: (key: string) => void;
  /** Open the "counts toward a habit" picker for a step. */
  onSetHabit: (key: string) => void;
  /** Open a step's details: emoji, note, link, optional, its own days. */
  onMore: (key: string) => void;
  /** Habits by id, to show a linked step's habit. */
  habitsById: Record<string, Habit>;
  onDelete: (key: string) => void;
  /** One press of − (−1) or + (1) on a step's length. */
  onAdjustDuration: (key: string, direction: 1 | -1) => void;
  /** Toggle whether a step is essential (kept in "essentials only" mode). */
  onToggleEssential: (key: string) => void;
  /** Enter in a step's title: the parent adds or moves to the next step. */
  onSubmitTitle?: (key: string) => void;
  /** Move a step one place up (-1) or down (1): the path for a keyboard or a
   *  screen reader, which can't drag. */
  onMove: (key: string, direction: 1 | -1) => void;
  /** Show the move buttons. Screen readers get the moves as actions anyway;
   *  on a wide screen they are buttons too, for the keyboard. */
  showMoveButtons?: boolean;
  /** The step whose title should take focus, once. */
  focusKey?: string | null;
  /** Notifies the parent so it can disable outer scrolling mid-drag. */
  onDraggingChange?: (dragging: boolean) => void;
}

const ROW_H = 96;

function minutesLabel(minutes: number | undefined): string {
  return minutes ? `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : 'no length set';
}

function hasDetails(row: DraftStepRow): boolean {
  return !!(row.note || row.url || row.optional || row.days?.length);
}

/** What a step's details hold, for a screen reader: ", optional, has a note". */
function detailsLabel(row: DraftStepRow): string {
  const parts = [
    row.optional && 'optional',
    row.days?.length && 'on some days only',
    row.note && 'has a note',
    row.url && 'has a link',
  ].filter(Boolean);
  return parts.length ? `: ${parts.join(', ')}` : '';
}

function move<T>(arr: T[], from: number, to: number): T[] {
  const copy = arr.slice();
  const [item] = copy.splice(from, 1);
  if (item !== undefined) copy.splice(to, 0, item);
  return copy;
}

/**
 * Drag-to-reorder editor for routine steps. Only the left handle starts a drag
 * (so the title stays editable and outer scroll is preserved). The dragged row
 * follows the finger while its neighbours slide out of the way; the new order
 * is committed on release. Built on RN Animated + gesture-handler's legacy pan
 * handler: no Reanimated dependency.
 */
export function DraggableStepEditor({
  steps,
  onReorder,
  onEditTitle,
  onSetTime,
  onSetHabit,
  onMore,
  habitsById,
  onDelete,
  onAdjustDuration,
  onToggleEssential,
  onSubmitTitle,
  onMove,
  showMoveButtons = false,
  focusKey,
  onDraggingChange,
}: DraggableStepEditorProps) {
  // `applyShifts` is a plain function called from gesture handlers, not a
  // hook, so the current setting is mirrored into a ref it can read.
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const theme = useTheme();

  const dragY = useRef(new Animated.Value(0)).current;
  const shifts = useRef<Record<string, Animated.Value>>({}).current;
  const stepsRef = useRef(steps);
  stepsRef.current = steps;

  const inputs = useRef<Record<string, TextInput | null>>({}).current;
  useEffect(() => {
    if (focusKey) inputs[focusKey]?.focus();
  }, [focusKey, inputs]);

  const activeKeyRef = useRef<string | null>(null);
  const activeIndexRef = useRef(0);
  const hoverIndexRef = useRef(0);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  function shiftFor(key: string): Animated.Value {
    if (!shifts[key]) shifts[key] = new Animated.Value(0);
    return shifts[key]!;
  }

  function applyShifts() {
    const a = activeIndexRef.current;
    const h = hoverIndexRef.current;
    stepsRef.current.forEach((row, i) => {
      if (row.key === activeKeyRef.current) return;
      let target = 0;
      if (a < h && i > a && i <= h) target = -ROW_H;
      else if (a > h && i >= h && i < a) target = ROW_H;
      // The dragged row follows the finger and is left alone: that is direct
      // manipulation, not decoration. What is animated here is the *other*
      // rows sliding aside to open a gap, which is decorative, so under
      // reduce-motion they snap to their new position instead.
      Animated.timing(shiftFor(row.key), {
        toValue: target,
        duration: reducedRef.current ? 0 : motion.duration.fast,
        useNativeDriver: false,
      }).start();
    });
  }

  function beginDrag(key: string, index: number) {
    activeKeyRef.current = key;
    activeIndexRef.current = index;
    hoverIndexRef.current = index;
    dragY.setValue(0);
    stepsRef.current.forEach((r) => shiftFor(r.key).setValue(0));
    setActiveKey(key);
    onDraggingChange?.(true);
    haptic.select();
  }

  function endDrag() {
    const a = activeIndexRef.current;
    const h = hoverIndexRef.current;
    if (a !== h) {
      onReorder(move(stepsRef.current, a, h));
      haptic.light();
    }
    activeKeyRef.current = null;
    setActiveKey(null);
    dragY.setValue(0);
    stepsRef.current.forEach((r) => shiftFor(r.key).setValue(0));
    onDraggingChange?.(false);
  }

  const onGestureEvent = (e: PanGestureHandlerGestureEvent) => {
    if (!activeKeyRef.current) return;
    const ty = e.nativeEvent.translationY;
    dragY.setValue(ty);
    const a = activeIndexRef.current;
    const n = stepsRef.current.length;
    const newHover = Math.max(0, Math.min(n - 1, a + Math.round(ty / ROW_H)));
    if (newHover !== hoverIndexRef.current) {
      hoverIndexRef.current = newHover;
      applyShifts();
    }
  };

  const onStateChange = (e: PanGestureHandlerStateChangeEvent, key: string, index: number) => {
    const { state, oldState } = e.nativeEvent;
    if (state === State.ACTIVE) beginDrag(key, index);
    else if (oldState === State.ACTIVE) endDrag();
  };

  return (
    <View>
      {steps.map((row, index) => {
        const active = row.key === activeKey;
        const translateY = active ? dragY : shiftFor(row.key);
        const name = row.title.trim() || `Step ${index + 1}`;
        const first = index === 0;
        const last = index === steps.length - 1;
        return (
          <Animated.View
            key={row.key}
            accessibilityActions={[
              ...(first ? [] : [{ name: 'moveUp', label: `Move ${name} up` }]),
              ...(last ? [] : [{ name: 'moveDown', label: `Move ${name} down` }]),
            ]}
            onAccessibilityAction={(e) => {
              if (e.nativeEvent.actionName === 'moveUp') onMove(row.key, -1);
              if (e.nativeEvent.actionName === 'moveDown') onMove(row.key, 1);
            }}
            style={[
              styles.row,
              {
                backgroundColor: theme.colors.surface,
                borderColor: active ? theme.colors.accent : theme.colors.border,
                transform: [{ translateY }],
                zIndex: active ? 10 : 1,
                ...(active ? (theme.shadow.lg as object) : {}),
              },
            ]}
          >
            <PanGestureHandler
              onGestureEvent={onGestureEvent}
              onHandlerStateChange={(e) => onStateChange(e, row.key, index)}
              activeOffsetY={[-6, 6]}
              failOffsetX={[-12, 12]}
            >
              <View style={styles.handle}>
                <Ionicons name="reorder-three-outline" size={22} color={theme.colors.textMuted} />
              </View>
            </PanGestureHandler>

            <View style={styles.rowBody}>
              <View style={styles.rowTop}>
                <TextInput
                  ref={(el) => {
                    inputs[row.key] = el;
                  }}
                  value={row.title}
                  onChangeText={(t) => onEditTitle(row.key, t)}
                  // Enter goes on to the next step, so a routine can be typed
                  // as a list rather than one "Add step" tap per line.
                  onSubmitEditing={() => onSubmitTitle?.(row.key)}
                  blurOnSubmit={false}
                  returnKeyType="next"
                  placeholder={`Step ${index + 1}`}
                  accessibilityLabel={`Step ${index + 1}`}
                  placeholderTextColor={theme.colors.textMuted}
                  editable={!active}
                  style={[styles.input, { color: theme.colors.text }]}
                />
                <Pressable
                  onPress={() => onDelete(row.key)}
                  style={styles.deleteBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${name}`}
                >
                  <Ionicons name="close" size={18} color={theme.colors.textFaint} />
                </Pressable>
              </View>

              <View style={styles.rowMeta}>
                {/* Essential star */}
                <Pressable
                  onPress={() => onToggleEssential(row.key)}
                  accessibilityRole="button"
                  accessibilityLabel={`Essential: ${name}`}
                  accessibilityState={{ selected: !!row.essential }}
                  aria-pressed={!!row.essential}
                  style={styles.metaChip}
                >
                  <Ionicons
                    name={row.essential ? 'star' : 'star-outline'}
                    size={15}
                    color={row.essential ? theme.colors.warning : theme.colors.textFaint}
                  />
                </Pressable>

                {/* Time */}
                <Pressable
                  onPress={() => onSetTime(row.key)}
                  style={styles.metaChip}
                  accessibilityRole="button"
                  accessibilityLabel={
                    row.timeBlock
                      ? `Time for ${name}: ${formatClock(row.timeBlock)}`
                      : `Set a time for ${name}`
                  }
                >
                  {row.timeBlock ? (
                    <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
                      {formatClock(row.timeBlock)}
                    </Text>
                  ) : (
                    <Ionicons name="time-outline" size={16} color={theme.colors.textMuted} />
                  )}
                </Pressable>

                {/* The habit it counts toward: its icon once linked. */}
                <Pressable
                  onPress={() => onSetHabit(row.key)}
                  style={styles.metaChip}
                  accessibilityRole="button"
                  accessibilityLabel={
                    row.habit
                      ? `${name} counts toward ${habitsById[row.habit.id]?.name ?? 'a habit no longer here'}`
                      : `Count ${name} toward a habit`
                  }
                >
                  {row.habit && habitsById[row.habit.id] ? (
                    <HabitIcon
                      icon={habitsById[row.habit.id]!.icon}
                      size={16}
                      color={habitsById[row.habit.id]!.color || theme.colors.accentDeep}
                    />
                  ) : (
                    <Ionicons
                      name={row.habit ? 'alert-circle-outline' : 'link-outline'}
                      size={16}
                      color={theme.colors.textMuted}
                    />
                  )}
                </Pressable>

                {/* Details: emoji, note, link, optional, its own days. Shows
                    the emoji once there is one, and a filled dot once any of
                    the rest is set. */}
                <Pressable
                  onPress={() => onMore(row.key)}
                  style={styles.metaChip}
                  accessibilityRole="button"
                  accessibilityLabel={`More about ${name}${detailsLabel(row)}`}
                >
                  {row.emoji ? (
                    <Text variant="body">{row.emoji}</Text>
                  ) : (
                    <Ionicons
                      name={hasDetails(row) ? 'ellipsis-horizontal-circle' : 'ellipsis-horizontal'}
                      size={16}
                      color={hasDetails(row) ? theme.colors.accentDeep : theme.colors.textMuted}
                    />
                  )}
                </Pressable>

                {/* Duration ± */}
                <View style={styles.durationGroup}>
                  <Pressable
                    onPress={() => onAdjustDuration(row.key, -1)}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 14 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Shorter: ${name}, ${minutesLabel(row.durationMinutes)}`}
                    style={styles.durBtn}
                  >
                    <Ionicons name="remove" size={15} color={theme.colors.textSecondary} />
                  </Pressable>
                  <Text variant="caption" color="textMuted" style={styles.durValue}>
                    {row.durationMinutes ? `${row.durationMinutes}m` : '–'}
                  </Text>
                  <Pressable
                    onPress={() => onAdjustDuration(row.key, 1)}
                    hitSlop={{ top: 8, bottom: 8, left: 14, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Longer: ${name}, ${minutesLabel(row.durationMinutes)}`}
                    style={styles.durBtn}
                  >
                    <Ionicons name="add" size={15} color={theme.colors.textSecondary} />
                  </Pressable>
                </View>

                {showMoveButtons && (
                  <View style={styles.moveGroup}>
                    <Pressable
                      onPress={() => onMove(row.key, -1)}
                      disabled={first}
                      hitSlop={{ top: 8, bottom: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${name} up`}
                      accessibilityState={{ disabled: first }}
                      aria-disabled={first}
                      style={[styles.durBtn, first && styles.moveOff]}
                    >
                      <Ionicons name="chevron-up" size={15} color={theme.colors.textSecondary} />
                    </Pressable>
                    <Pressable
                      onPress={() => onMove(row.key, 1)}
                      disabled={last}
                      hitSlop={{ top: 8, bottom: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${name} down`}
                      accessibilityState={{ disabled: last }}
                      aria-disabled={last}
                      style={[styles.durBtn, last && styles.moveOff]}
                    >
                      <Ionicons name="chevron-down" size={15} color={theme.colors.textSecondary} />
                    </Pressable>
                  </View>
                )}
              </View>
            </View>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'stretch',
    marginBottom: spacing.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  handle: {
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, justifyContent: 'center', paddingRight: spacing['sm+'], gap: spacing.sm },
  rowTop: { flexDirection: 'row', alignItems: 'center' },
  // `minHeight` rather than a bare line of text: on the web the input element
  // is the target, and one line of 15px text is 18px tall, under the minimum,
  // and a click beside the text landed on the row instead of the field.
  input: { flex: 1, minHeight: 24, fontSize: INPUT_FONT_SIZE, paddingVertical: 0 },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  metaChip: {
    minWidth: 34,
    height: 28,
    paddingHorizontal: spacing['xs+'],
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationGroup: { flexDirection: 'row', alignItems: 'center', gap: spacing['2xs'] },
  durBtn: {
    width: 26,
    height: 28,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Taps on the number go to the button nearer the finger.
  durValue: { pointerEvents: 'none', minWidth: 30, textAlign: 'center' },
  moveGroup: { flexDirection: 'row', marginLeft: 'auto' },
  moveOff: { opacity: 0.3 },
  deleteBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
