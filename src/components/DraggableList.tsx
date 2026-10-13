import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useRef, useState } from 'react';
import { Animated, type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import {
  PanGestureHandler,
  type PanGestureHandlerGestureEvent,
  type PanGestureHandlerStateChangeEvent,
  State,
} from 'react-native-gesture-handler';

import { motion, spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/hooks/useTheme';
import { haptic } from '@/utils';

interface DraggableListProps<T> {
  items: T[];
  keyExtractor: (item: T) => string;
  renderItem: (item: T, isActive: boolean) => React.ReactNode;
  /** Receives the full key order after a drag settles. */
  onReorder: (orderedKeys: string[]) => void;
  /** Lets the parent freeze outer scrolling while a drag is in flight. */
  onDraggingChange?: (dragging: boolean) => void;
}

/** Height assumed for a row that hasn't reported its layout yet. */
const FALLBACK_ROW_H = 64;

function move<T>(arr: T[], from: number, to: number): T[] {
  const copy = arr.slice();
  const [item] = copy.splice(from, 1);
  if (item !== undefined) copy.splice(to, 0, item);
  return copy;
}

/**
 * Drag-to-reorder list for **variable-height** rows.
 *
 * `DraggableStepEditor` solves the same problem for routine steps but assumes a
 * fixed 64pt row, which doesn't hold for task rows (they grow with description,
 * category and recurrence lines). This component measures each row via
 * `onLayout` and drives the hover calculation off real cumulative offsets, so
 * rows of any height land where the user expects.
 *
 * Only the left handle starts a drag, so row-level gestures (swipe to complete,
 * tap to edit) and outer scrolling all still work. Built on RN `Animated` +
 * gesture-handler's legacy pan handler — no Reanimated dependency, matching the
 * rest of the codebase.
 */
export function DraggableList<T>({
  items,
  keyExtractor,
  renderItem,
  onReorder,
  onDraggingChange,
}: DraggableListProps<T>) {
  const theme = useTheme();
  // `applyShifts` is a plain function called from gesture handlers, not a
  // hook, so the current setting is mirrored into a ref it can read.
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const dragY = useRef(new Animated.Value(0)).current;
  const shifts = useRef<Record<string, Animated.Value>>({}).current;
  const heights = useRef<Record<string, number>>({}).current;

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const activeKeyRef = useRef<string | null>(null);
  const activeIndexRef = useRef(0);
  const hoverIndexRef = useRef(0);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const shiftFor = (key: string): Animated.Value => {
    if (!shifts[key]) shifts[key] = new Animated.Value(0);
    return shifts[key]!;
  };

  const heightOf = (key: string) => heights[key] ?? FALLBACK_ROW_H;

  /** Vertical centre of each row in the current (un-dragged) layout. */
  const centers = (): number[] => {
    let top = 0;
    return itemsRef.current.map((item) => {
      const h = heightOf(keyExtractor(item));
      const c = top + h / 2;
      top += h;
      return c;
    });
  };

  function applyShifts() {
    const a = activeIndexRef.current;
    const h = hoverIndexRef.current;
    const activeH = heightOf(activeKeyRef.current ?? '');
    itemsRef.current.forEach((item, i) => {
      const key = keyExtractor(item);
      if (key === activeKeyRef.current) return;
      let target = 0;
      if (a < h && i > a && i <= h) target = -activeH;
      else if (a > h && i >= h && i < a) target = activeH;
      // The dragged row follows the finger and is left alone — that is direct
      // manipulation, not decoration. What is animated here is the *other*
      // rows sliding aside to open a gap, which is decorative, so under
      // reduce-motion they snap to their new position instead.
      Animated.timing(shiftFor(key), {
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
    itemsRef.current.forEach((i) => shiftFor(keyExtractor(i)).setValue(0));
    setActiveKey(key);
    onDraggingChange?.(true);
    haptic.select();
  }

  function endDrag() {
    const a = activeIndexRef.current;
    const h = hoverIndexRef.current;
    if (a !== h) {
      onReorder(move(itemsRef.current, a, h).map(keyExtractor));
      haptic.light();
    }
    activeKeyRef.current = null;
    setActiveKey(null);
    dragY.setValue(0);
    itemsRef.current.forEach((i) => shiftFor(keyExtractor(i)).setValue(0));
    onDraggingChange?.(false);
  }

  const onGestureEvent = (e: PanGestureHandlerGestureEvent) => {
    if (!activeKeyRef.current) return;
    const ty = e.nativeEvent.translationY;
    dragY.setValue(ty);

    const a = activeIndexRef.current;
    const cs = centers();
    const activeCentre = (cs[a] ?? 0) + ty;

    // Walk outward from the origin index to find the slot the dragged row's
    // centre has crossed into.
    let next = a;
    if (ty > 0) {
      for (let i = a + 1; i < cs.length; i++) if (activeCentre >= (cs[i] ?? 0)) next = i;
    } else {
      for (let i = a - 1; i >= 0; i--) if (activeCentre <= (cs[i] ?? 0)) next = i;
    }

    if (next !== hoverIndexRef.current) {
      hoverIndexRef.current = next;
      applyShifts();
    }
  };

  const onStateChange = (e: PanGestureHandlerStateChangeEvent, key: string, index: number) => {
    const { state, oldState } = e.nativeEvent;
    if (state === State.ACTIVE) beginDrag(key, index);
    else if (oldState === State.ACTIVE) endDrag();
  };

  const measure = (key: string) => (e: LayoutChangeEvent) => {
    heights[key] = e.nativeEvent.layout.height;
  };

  return (
    <View>
      {items.map((item, index) => {
        const key = keyExtractor(item);
        const active = key === activeKey;
        const translateY = active ? dragY : shiftFor(key);
        return (
          <Animated.View
            key={key}
            onLayout={measure(key)}
            style={[
              styles.row,
              {
                backgroundColor: active ? theme.colors.surface : 'transparent',
                borderRadius: active ? theme.radius.lg : 0,
                transform: [{ translateY }],
                zIndex: active ? 10 : 1,
                ...(active ? (theme.shadow.lg as object) : {}),
              },
            ]}
          >
            <PanGestureHandler
              onGestureEvent={onGestureEvent}
              onHandlerStateChange={(e) => onStateChange(e, key, index)}
              activeOffsetY={[-6, 6]}
              failOffsetX={[-12, 12]}
            >
              <View
                style={styles.handle}
                accessibilityRole="button"
                accessibilityLabel="Drag to reorder"
                // Dragging is a gesture a screen reader can't make; the same
                // move is offered as named actions instead.
                accessibilityActions={[
                  { name: 'moveUp', label: 'Move up' },
                  { name: 'moveDown', label: 'Move down' },
                ]}
                onAccessibilityAction={(e) => {
                  const to = e.nativeEvent.actionName === 'moveUp' ? index - 1 : index + 1;
                  if (to < 0 || to >= items.length) return;
                  onReorder(move(items, index, to).map(keyExtractor));
                }}
              >
                <Ionicons name="reorder-two-outline" size={20} color={theme.colors.textFaint} />
              </View>
            </PanGestureHandler>

            <View style={styles.content}>{renderItem(item, active)}</View>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  handle: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  content: { flex: 1, minWidth: 0 },
});
