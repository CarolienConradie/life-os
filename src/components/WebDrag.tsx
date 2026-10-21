import React, { useEffect, useRef, useState } from 'react';
import { Platform, type StyleProp, View, type ViewStyle } from 'react-native';

/** What a dragged task carries. */
const TASK_DRAG_TYPE = 'application/x-lifeos-task';

/**
 * A task that can be dragged with a mouse, on the web (item 13): it carries
 * the task's id. Elsewhere it's just its children.
 */
export function WebDraggable({
  id,
  enabled,
  children,
}: {
  id: string;
  enabled: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<View>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || !enabled) return;
    // On the web a View is its element.
    const node = ref.current as unknown as HTMLElement | null;
    if (!node) return;
    node.draggable = true;
    const onStart = (e: DragEvent) => {
      if (!e.dataTransfer) return;
      e.dataTransfer.setData(TASK_DRAG_TYPE, id);
      e.dataTransfer.effectAllowed = 'move';
    };
    node.addEventListener('dragstart', onStart);
    return () => {
      node.draggable = false;
      node.removeEventListener('dragstart', onStart);
    };
  }, [id, enabled]);
  return <View ref={ref}>{children}</View>;
}

/**
 * Where a dragged task can be dropped, on the web: lit while one is over it,
 * and handed the task's id when it's let go.
 */
export function WebDropZone({
  enabled,
  onDrop,
  style,
  activeStyle,
  children,
}: {
  enabled: boolean;
  onDrop: (taskId: string) => void;
  style?: StyleProp<ViewStyle>;
  activeStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const ref = useRef<View>(null);
  const [over, setOver] = useState(false);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  useEffect(() => {
    if (Platform.OS !== 'web' || !enabled) return;
    const node = ref.current as unknown as HTMLElement | null;
    if (!node) return;
    const carriesTask = (e: DragEvent) => !!e.dataTransfer?.types.includes(TASK_DRAG_TYPE);
    const onOver = (e: DragEvent) => {
      if (!carriesTask(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const onLeave = () => setOver(false);
    const onDropped = (e: DragEvent) => {
      const id = e.dataTransfer?.getData(TASK_DRAG_TYPE);
      setOver(false);
      if (!id) return;
      e.preventDefault();
      drop.current(id);
    };
    node.addEventListener('dragover', onOver);
    node.addEventListener('dragleave', onLeave);
    node.addEventListener('drop', onDropped);
    return () => {
      node.removeEventListener('dragover', onOver);
      node.removeEventListener('dragleave', onLeave);
      node.removeEventListener('drop', onDropped);
    };
  }, [enabled]);
  return (
    <View ref={ref} style={[style, over && activeStyle]}>
      {children}
    </View>
  );
}
