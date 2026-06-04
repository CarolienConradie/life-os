import React, { useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, TextInput, View } from 'react-native';
import {
  PanGestureHandler,
  State,
  type PanGestureHandlerGestureEvent,
  type PanGestureHandlerStateChangeEvent,
} from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';

import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import { haptic, formatClock } from '@/utils';

export interface DraftStepRow {
  key: string;
  title: string;
  timeBlock?: string;
}

interface DraggableStepEditorProps {
  steps: DraftStepRow[];
  onReorder: (steps: DraftStepRow[]) => void;
  onEditTitle: (key: string, title: string) => void;
  onSetTime: (key: string) => void;
  onDelete: (key: string) => void;
  /** Notifies the parent so it can disable outer scrolling mid-drag. */
  onDraggingChange?: (dragging: boolean) => void;
}

const ROW_H = 64;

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
 * handler — no Reanimated dependency.
 */
export function DraggableStepEditor({
  steps,
  onReorder,
  onEditTitle,
  onSetTime,
  onDelete,
  onDraggingChange,
}: DraggableStepEditorProps) {
  const theme = useTheme();

  const dragY = useRef(new Animated.Value(0)).current;
  const shifts = useRef<Record<string, Animated.Value>>({}).current;
  const stepsRef = useRef(steps);
  stepsRef.current = steps;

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
      Animated.timing(shiftFor(row.key), {
        toValue: target,
        duration: 140,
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
        return (
          <Animated.View
            key={row.key}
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

            <TextInput
              value={row.title}
              onChangeText={(t) => onEditTitle(row.key, t)}
              placeholder={`Step ${index + 1}`}
              placeholderTextColor={theme.colors.textFaint}
              editable={!active}
              style={[styles.input, { color: theme.colors.text }]}
            />

            <Pressable onPress={() => onSetTime(row.key)} hitSlop={6} style={styles.timeBtn}>
              {row.timeBlock ? (
                <Text variant="caption" color="accentDeep" style={{ fontWeight: '600' }}>
                  {formatClock(row.timeBlock)}
                </Text>
              ) : (
                <Ionicons name="time-outline" size={18} color={theme.colors.textMuted} />
              )}
            </Pressable>

            <Pressable onPress={() => onDelete(row.key)} hitSlop={6} style={styles.deleteBtn}>
              <Ionicons name="close" size={18} color={theme.colors.textFaint} />
            </Pressable>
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
    alignItems: 'center',
    gap: 6,
    paddingRight: 10,
    marginBottom: 8,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  handle: {
    width: 40,
    height: ROW_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
  timeBtn: {
    minWidth: 36,
    height: 32,
    paddingHorizontal: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtn: {
    width: 28,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
