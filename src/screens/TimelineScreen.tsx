import Ionicons from '@expo/vector-icons/Ionicons';
import { type RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import {
  type HandlerStateChangeEvent,
  PanGestureHandler,
  type PanGestureHandlerEventPayload,
  type PanGestureHandlerGestureEvent,
  State,
} from 'react-native-gesture-handler';

import { IconButton } from '@/components/IconButton';
import { Pressable } from '@/components/Pressable';
import { Screen } from '@/components/Screen';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { TimePicker } from '@/components/TimePicker';
import { radius, spacing } from '@/constants/theme';
import { type RecurrenceScope, RecurrenceScopeSheet } from '@/features';
import { useNow } from '@/hooks/useNow';
import { useTaskLists } from '@/hooks/useTaskLists';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList, MainTabParamList } from '@/navigation/types';
import { selectActiveRoutines, useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import type { ISODateString, Task, TaskOverride } from '@/types';
import {
  addDays,
  buildDayTimeline,
  DEFAULT_BLOCK_MINUTES,
  formatDuration,
  formatLongDate,
  haptic,
  isRecurring,
  MIN_BLOCK_MINUTES,
  type TimelineBlock,
  timeOfMinutes,
  type UnscheduledTask,
} from '@/utils';
import { loadOf } from '@/utils/dayLoad';
import { routineBands as buildRoutineBands } from '@/utils/routineBands';

type TimelineRoute = RouteProp<MainTabParamList, 'Timeline'>;
type Nav = NativeStackNavigationProp<AppStackParamList>;

const PX_PER_MIN = 1; // 60px per hour
const GUTTER = 52;
const HOUR_PX = 60 * PX_PER_MIN;
/** Minimum rendered block height so a short task stays readable/tappable. */
const MIN_RENDER_MIN = 22;
/** Drag snaps to this grid, in minutes. */
const SNAP = 15;
const DAY_MINUTES = 24 * 60;
/** How long a scroll position is left alone before coming back to Plan returns
 *  to the present. */
const PLACE_AGAIN_MS = 60 * 60_000;
/** Gutter width expressed as a % of grid width, so lane maths can use % widths. */
const GUTTER_PCT = 14;

/* The working window the auto-scheduler fills into, and the free-time
   baseline, now comes from settings (`dateTimePrefs.dayStartMinutes` /
   `dayEndMinutes`) rather than a hard-coded 09:00–21:00. */

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const snapTo = (minutes: number) => Math.round(minutes / SNAP) * SNAP;

/** A band tall enough, per step, to draw its steps inside it. */
const SEGMENT_MIN_PX = 14;
/** A band tall enough for its name and its caption on two lines. */
const TWO_LINE_PX = 40;

export function TimelineScreen() {
  const theme = useTheme();
  const nav = useNavigation<Nav>();
  const route = useRoute<TimelineRoute>();
  const todayStr = useToday();

  const [date, setDate] = useState(route.params?.date ?? todayStr);
  const [assignTask, setAssignTask] = useState<UnscheduledTask | null>(null);

  const tasks = useTasksStore((s) => s.tasks);
  const update = useTasksStore((s) => s.update);
  const updateOccurrence = useTasksStore((s) => s.updateOccurrence);
  const routines = useRoutinesStore(selectActiveRoutines);
  const lists = useTaskLists();
  const workStart = useSettingsStore((s) => s.dateTimePrefs.dayStartMinutes);
  const workEnd = useSettingsStore((s) => s.dateTimePrefs.dayEndMinutes);

  const { blocks, unscheduled } = useMemo(() => buildDayTimeline(tasks, date), [tasks, date]);

  // Tray → grid drag state
  const gridRef = useRef<View>(null);
  const rootRef = useRef<View>(null);
  const originRef = useRef({ x: 0, y: 0 });
  const previewXY = useRef(new Animated.ValueXY()).current;
  const [dragTask, setDragTask] = useState<Task | null>(null);
  // A pending edit to a repeating task, held until the user says whether it
  // applies to this occurrence or the whole series.
  const [pendingEdit, setPendingEdit] = useState<{
    task: Task;
    occurrenceDate: ISODateString;
    patch: TaskOverride;
    label: string;
  } | null>(null);

  // Each routine on the day: its plan, or, once run, the run itself, read
  // off its logs (`utils/routineBands.ts`). Skipped is gone from the plan;
  // replaced stays, as a trace of what was meant to happen. Redrawn each
  // minute so a run under way grows toward its end.
  const nowMs = useNow(60_000);
  const routineBands = useMemo(
    () => buildRoutineBands(routines, date, nowMs, todayStr),
    [routines, date, nowMs, todayStr],
  );

  const { startHour, endHour } = useMemo(() => {
    // Baseline the visible grid on the planning window (padded by an hour each
    // side), then widen it to cover anything scheduled outside those hours.
    let minM = Math.max(0, workStart - 60);
    let maxM = Math.min(DAY_MINUTES, workEnd + 60);
    for (const b of blocks) {
      minM = Math.min(minM, b.startMinutes);
      maxM = Math.max(maxM, b.startMinutes + b.durationMinutes);
    }
    for (const b of routineBands) {
      minM = Math.min(minM, b.startMinutes);
      maxM = Math.max(maxM, b.startMinutes + b.durationMinutes);
    }
    return {
      startHour: Math.max(0, Math.floor(minM / 60)),
      endHour: Math.min(24, Math.ceil(maxM / 60)),
    };
  }, [blocks, routineBands, workStart, workEnd]);

  const startMin = startHour * 60;
  const gridHeight = (endHour - startHour) * HOUR_PX;
  const topFor = (minutes: number) => (minutes - startMin) * PX_PER_MIN;

  const isToday = date === todayStr;
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const showNow = isToday && nowMinutes >= startMin && nowMinutes <= endHour * 60;
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);

  // Today opens at the present, a third of the way down. The grid starts at
  // seven, so an evening's plan used to open on a morning that was over.
  const gridScrollRef = useRef<ScrollView>(null);
  const placed = useRef({ height: 0, at: 0 });
  const showPresent = useCallback(() => {
    const at = new Date();
    const minutes = at.getHours() * 60 + at.getMinutes();
    if (!isToday || minutes < startMin || minutes > endHour * 60) return;
    if (placed.current.height === 0 || at.getTime() - placed.current.at < PLACE_AGAIN_MS) return;
    placed.current.at = at.getTime();
    const y = (minutes - startMin) * PX_PER_MIN - placed.current.height / 3;
    gridScrollRef.current?.scrollTo({ y: Math.max(0, y), animated: false });
  }, [isToday, startMin, endHour]);
  useFocusEffect(showPresent);

  function catColor(task: Task): string {
    return lists.find((l) => l.id === task.category)?.color ?? theme.colors.textMuted;
  }

  function shiftDay(delta: number) {
    setDate((d) => addDays(d, delta));
  }

  /**
   * Every timeline edit funnels through here. A one-off task is written
   * straight through, onto the day being looked at; a repeating one asks
   * first, because writing to the task would move every future occurrence,
   * which is what dragging used to do, silently.
   *
   * A repeating task's date is never part of the edit. Its occurrence keeps
   * its day; "all from now" changes the time and length, not the date. Writing
   * the viewed day as the series' due date jumped the series to it from a
   * future day, and every occurrence in between vanished unrecorded.
   */
  function applyEdit(task: Task, occurrenceDate: ISODateString, patch: TaskOverride) {
    if (!isRecurring(task.recurrence)) {
      // Placing a one-off on a day it isn't due plans it there (0065): an
      // overdue task given a time today stays overdue, honestly, rather than
      // having its deadline moved to make the plan right.
      void update(task.id, task.dueDate === date ? patch : { ...patch, plannedOn: date });
      return;
    }
    setPendingEdit({ task, occurrenceDate, patch, label: task.title });
  }

  function resolvePendingEdit(scope: RecurrenceScope) {
    if (!pendingEdit) return;
    const { task, occurrenceDate, patch } = pendingEdit;
    if (scope === 'series') void update(task.id, patch);
    // The occurrence the block is, not the series' next due date, which put
    // a drag on Thursday's block onto today's.
    else void updateOccurrence(task.id, occurrenceDate, patch);
    setPendingEdit(null);
  }

  function onAssignTime(time: string | undefined) {
    if (assignTask && time)
      applyEdit(assignTask.task, assignTask.occurrenceDate, { dueTime: time });
    setAssignTask(null);
  }

  const measureOrigin = () => {
    rootRef.current?.measureInWindow((x, y) => {
      originRef.current = { x, y };
    });
  };

  // Drop an unscheduled task at the pointer's Y over the grid.
  function dropTaskAt({ task, occurrenceDate }: UnscheduledTask, absoluteY: number) {
    gridRef.current?.measureInWindow((_gx, gy, _gw, gh) => {
      if (absoluteY >= gy && absoluteY <= gy + gh) {
        const minutes = clamp(
          snapTo((absoluteY - gy) / PX_PER_MIN + startMin),
          0,
          DAY_MINUTES - SNAP,
        );
        haptic.success();
        applyEdit(task, occurrenceDate, { dueTime: timeOfMinutes(minutes) });
      }
    });
  }

  const scheduledMinutes = blocks.reduce((s, b) => s + b.durationMinutes, 0);

  // Day load
  // The one reckoning the weekly review uses too (`utils/dayLoad.ts`).
  // On today, only the time still ahead counts as free.
  const windowStart = isToday ? clamp(snapTo(nowMinutes), workStart, workEnd) : workStart;
  const { free: freeMins, over: overbook } = loadOf({
    blocks,
    bands: routineBands,
    unscheduledMinutes: unscheduled.map((u) => u.task.estimateMinutes ?? DEFAULT_BLOCK_MINUTES),
    windowStart,
    windowEnd: workEnd,
  });

  return (
    <Screen>
      <View ref={rootRef} onLayout={measureOrigin} style={styles.root}>
        {/* Header */}
        <View style={styles.header}>
          {/* A tab has nothing to go back to: the day arrows below are the
              navigation here. */}
          <View style={{ width: 40 }} />
          <View style={styles.headerCenter}>
            <Text variant="heading" heading={1}>
              {isToday ? 'Today' : formatLongDate(new Date(`${date}T00:00:00`))}
            </Text>
            {scheduledMinutes > 0 && (
              <Text variant="caption" color="textMuted">
                {formatDuration(scheduledMinutes)} scheduled
              </Text>
            )}
          </View>
          {!isToday ? (
            <Pressable
              onPress={() => setDate(todayStr)}
              style={[styles.todayBtn, { borderColor: theme.colors.border }]}
              accessibilityRole="button"
              accessibilityLabel="Jump to today"
            >
              <Text variant="caption" color="textSecondary" style={{ fontWeight: '600' }}>
                Today
              </Text>
            </Pressable>
          ) : (
            <View style={{ width: 40 }} />
          )}
        </View>

        {/* Day navigation */}
        <View style={styles.dayNav}>
          <IconButton
            icon="chevron-back-outline"
            tone="soft"
            size={18}
            onPress={() => shiftDay(-1)}
            accessibilityLabel="Previous day"
          />
          <Text variant="body" color="textSecondary">
            {formatLongDate(new Date(`${date}T00:00:00`))}
          </Text>
          <IconButton
            icon="chevron-forward-outline"
            tone="soft"
            size={18}
            onPress={() => shiftDay(1)}
            accessibilityLabel="Next day"
          />
        </View>

        {/* Day load summary */}
        <View style={styles.loadRow}>
          <Text variant="caption" color="textMuted">
            {formatDuration(scheduledMinutes) || '0m'} scheduled ·{' '}
            {formatDuration(freeMins) || '0m'} free
          </Text>
          {overbook > 0 && (
            <Text variant="caption" style={{ color: theme.colors.warning, fontWeight: '600' }}>
              ~{formatDuration(overbook)} won’t fit
            </Text>
          )}
        </View>

        {/* Unscheduled tray */}
        {unscheduled.length > 0 && (
          <View style={styles.tray}>
            <View style={styles.trayHeader}>
              <Text variant="label" color="textMuted" style={styles.trayLabel}>
                Unscheduled · {unscheduled.length} · drag or tap to place
              </Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.trayRow}
            >
              {unscheduled.map((u) => (
                <TrayChip
                  key={`${u.task.id}-${u.occurrenceDate}`}
                  task={u.task}
                  color={catColor(u.task)}
                  onTap={() => setAssignTask(u)}
                  previewXY={previewXY}
                  origin={originRef}
                  onDragStart={() => {
                    measureOrigin();
                    setDragTask(u.task);
                    haptic.success();
                  }}
                  onDragEnd={(absoluteY) => {
                    dropTaskAt(u, absoluteY);
                    setDragTask(null);
                  }}
                  onDragCancel={() => setDragTask(null)}
                />
              ))}
            </ScrollView>
          </View>
        )}

        {/* Grid */}
        <ScrollView
          ref={gridScrollRef}
          onLayout={(e) => {
            placed.current.height = e.nativeEvent.layout.height;
            showPresent();
          }}
          style={styles.gridScroll}
          contentContainerStyle={styles.gridScrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View ref={gridRef} style={[styles.grid, { height: gridHeight }]}>
            {hours.map((h, i) => (
              <View key={h} style={[styles.hourRow, { top: i * HOUR_PX }]}>
                <Text variant="caption" color="textMuted" style={styles.hourLabel}>
                  {formatHour(h)}
                </Text>
                <View style={[styles.hourLine, { backgroundColor: theme.colors.borderSoft }]} />
              </View>
            ))}

            {routineBands.map((band) => {
              const height = Math.max(MIN_RENDER_MIN, band.durationMinutes) * PX_PER_MIN;
              const planned = band.segments.reduce((t, s) => t + s.minutes, 0);
              // Steps inside the band when each has room, after the name.
              const showSteps = planned > 0 && height - 34 >= band.segments.length * SEGMENT_MIN_PX;
              return (
                <Pressable
                  key={`routine-${band.routine.id}`}
                  hitSlop={0}
                  // Today's band opens the routine to run; another day's, its
                  // page, with that day among its runs.
                  onPress={() =>
                    isToday
                      ? nav.navigate('RoutinePlayer', { routineId: band.routine.id })
                      : nav.navigate('RoutineDetail', { routineId: band.routine.id })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${band.routine.name}${band.caption ? `, ${band.caption}` : ''}`}
                  style={({ pressed }) => [
                    styles.routineBand,
                    {
                      top: topFor(band.startMinutes),
                      height,
                      // A replaced band reads as a trace of the plan rather
                      // than part of it: no fill, a dashed edge, the name
                      // struck through. A band with no length is dashed too:
                      // its height is a placeholder, not a claim.
                      backgroundColor: band.replacedBy ? 'transparent' : theme.colors.accentSoft,
                      borderColor: band.replacedBy ? theme.colors.border : theme.colors.accent,
                      borderStyle: band.replacedBy || band.lengthUnknown ? 'dashed' : 'solid',
                      justifyContent: showSteps ? 'flex-start' : 'center',
                    },
                    pressed && { opacity: theme.interaction.pressedOpacity },
                  ]}
                >
                  <Text
                    variant="caption"
                    color={band.replacedBy ? 'textMuted' : 'accentDeep'}
                    numberOfLines={1}
                    style={[
                      { fontWeight: '600' },
                      band.replacedBy && { textDecorationLine: 'line-through' },
                    ]}
                  >
                    {band.routine.name}
                    {/* Too short for two lines: the caption joins the name. */}
                    {band.caption && height < TWO_LINE_PX ? (
                      <Text variant="caption" color="textMuted" style={{ fontWeight: '400' }}>
                        {` · ${band.caption}`}
                      </Text>
                    ) : null}
                  </Text>
                  {band.caption && height >= TWO_LINE_PX && (
                    <Text variant="caption" color="textMuted" numberOfLines={1}>
                      {band.caption}
                    </Text>
                  )}
                  {showSteps && (
                    <View style={styles.bandSteps}>
                      {band.segments.map((seg) => (
                        <View
                          key={seg.stepId}
                          style={[
                            styles.bandStep,
                            {
                              flexGrow: seg.minutes,
                              borderTopColor: theme.colors.accent + '33',
                            },
                          ]}
                        >
                          <Text
                            variant="caption"
                            color="textMuted"
                            numberOfLines={1}
                            style={seg.state === 'done' && { textDecorationLine: 'line-through' }}
                          >
                            {seg.emoji ? `${seg.emoji} ` : ''}
                            {seg.title}
                            {seg.state === 'skipped' ? ' · set aside' : ''}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </Pressable>
              );
            })}

            {showNow && (
              <View style={[styles.nowLine, { top: topFor(nowMinutes) }]} pointerEvents="none">
                <View style={[styles.nowDot, { backgroundColor: theme.colors.danger }]} />
                <View style={[styles.nowBar, { backgroundColor: theme.colors.danger }]} />
              </View>
            )}

            {blocks.map((block) => (
              <TaskBlockView
                key={block.key}
                block={block}
                top={topFor(block.startMinutes)}
                color={catColor(block.task)}
                onPress={() => nav.navigate('TaskDetail', { taskId: block.task.id })}
                onRetime={(startMinutes) =>
                  applyEdit(block.task, block.occurrenceDate, {
                    dueTime: timeOfMinutes(startMinutes),
                  })
                }
                onResize={(durationMinutes) =>
                  applyEdit(block.task, block.occurrenceDate, { estimateMinutes: durationMinutes })
                }
              />
            ))}
          </View>
        </ScrollView>
      </View>

      {/* Floating drag preview (over everything, fixed to the viewport) */}
      {dragTask && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.dragPreview,
            {
              backgroundColor: theme.colors.surface,
              borderColor: catColor(dragTask),
              transform: [{ translateX: previewXY.x }, { translateY: previewXY.y }],
            },
          ]}
        >
          <View style={[styles.trayDot, { backgroundColor: catColor(dragTask) }]} />
          <Text variant="caption" numberOfLines={1} style={styles.trayTitle}>
            {dragTask.title}
          </Text>
        </Animated.View>
      )}

      {/* Assign-time sheet */}
      <SheetOrModal
        visible={!!assignTask}
        onClose={() => setAssignTask(null)}
        title={assignTask ? `Schedule “${assignTask.task.title}”` : 'Schedule'}
      >
        <View style={styles.assignSheet}>
          <TimePicker
            value={undefined}
            onChange={onAssignTime}
            label="Pick a time"
            allowClear={false}
          />
        </View>
      </SheetOrModal>

      <RecurrenceScopeSheet
        date={pendingEdit ? pendingEdit.occurrenceDate : null}
        title={pendingEdit ? `Move “${pendingEdit.label}”` : undefined}
        onClose={() => setPendingEdit(null)}
        onPick={resolvePendingEdit}
      />
    </Screen>
  );
}

/** A tray item: tap to open the time picker, or drag onto the grid to place it. */
function TrayChip({
  task,
  color,
  onTap,
  previewXY,
  origin,
  onDragStart,
  onDragEnd,
  onDragCancel,
}: {
  task: Task;
  color: string;
  onTap: () => void;
  previewXY: Animated.ValueXY;
  origin: React.MutableRefObject<{ x: number; y: number }>;
  onDragStart: () => void;
  onDragEnd: (absoluteY: number) => void;
  onDragCancel: () => void;
}) {
  const theme = useTheme();
  const draggingRef = useRef(false);

  // Window → container-local coordinates, offset so the preview sits under the
  // finger. Container origin accounts for the safe area, sidebar and padding.
  const place = (absoluteX: number, absoluteY: number) => {
    previewXY.setValue({
      x: absoluteX - origin.current.x - 90,
      y: absoluteY - origin.current.y - 20,
    });
  };

  function onGesture(e: PanGestureHandlerGestureEvent) {
    place(e.nativeEvent.absoluteX, e.nativeEvent.absoluteY);
  }
  function onState(e: HandlerStateChangeEvent<PanGestureHandlerEventPayload>) {
    const st = e.nativeEvent.state;
    if (st === State.ACTIVE) {
      draggingRef.current = true;
      place(e.nativeEvent.absoluteX, e.nativeEvent.absoluteY);
      onDragStart();
    } else if (st === State.END) {
      if (draggingRef.current) onDragEnd(e.nativeEvent.absoluteY);
      draggingRef.current = false;
    } else if (st === State.CANCELLED || st === State.FAILED) {
      if (draggingRef.current) onDragCancel();
      draggingRef.current = false;
    }
  }

  return (
    <PanGestureHandler
      onGestureEvent={onGesture}
      onHandlerStateChange={onState}
      activeOffsetY={[-12, 12]}
    >
      <Pressable
        onPress={onTap}
        accessibilityRole="button"
        accessibilityLabel={`Schedule ${task.title}`}
        style={({ pressed }) => [
          styles.trayChip,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
          pressed && { opacity: 0.8 },
        ]}
      >
        <View style={[styles.trayDot, { backgroundColor: color }]} />
        <Text variant="caption" numberOfLines={1} style={styles.trayTitle}>
          {task.title}
        </Text>
        {task.estimateMinutes ? (
          <Text variant="caption" color="textMuted">
            {formatDuration(task.estimateMinutes)}
          </Text>
        ) : null}
        <Ionicons name="add" size={14} color={theme.colors.textMuted} />
      </Pressable>
    </PanGestureHandler>
  );
}

function TaskBlockView({
  block,
  top,
  color,
  onPress,
  onRetime,
  onResize,
}: {
  block: TimelineBlock;
  top: number;
  color: string;
  onPress: () => void;
  onRetime: (startMinutes: number) => void;
  onResize: (durationMinutes: number) => void;
}) {
  const theme = useTheme();
  const dragY = useRef(new Animated.Value(0)).current;
  const extraH = useRef(new Animated.Value(0)).current;
  const resizeRef = useRef(null);
  const [active, setActive] = useState(false);

  const laneWidthPct = 100 / block.laneCount;
  const contentPct = (100 - GUTTER_PCT) / 100;
  const baseHeight = Math.max(MIN_RENDER_MIN, block.durationMinutes) * PX_PER_MIN;
  const animatedHeight = extraH.interpolate({
    inputRange: [MIN_RENDER_MIN - baseHeight, 0, DAY_MINUTES],
    outputRange: [MIN_RENDER_MIN, baseHeight, baseHeight + DAY_MINUTES],
    extrapolate: 'clamp',
  });

  const onBodyGesture = Animated.event([{ nativeEvent: { translationY: dragY } }], {
    useNativeDriver: false,
  });
  function onBodyState(e: HandlerStateChangeEvent<PanGestureHandlerEventPayload>) {
    const st = e.nativeEvent.state;
    if (st === State.ACTIVE) {
      setActive(true);
    } else if (st === State.END || st === State.CANCELLED || st === State.FAILED) {
      if (st === State.END && Math.abs(e.nativeEvent.translationY) > 4) {
        const deltaMin = e.nativeEvent.translationY / PX_PER_MIN;
        const newStart = clamp(
          snapTo(block.startMinutes + deltaMin),
          0,
          DAY_MINUTES - block.durationMinutes,
        );
        if (newStart !== block.startMinutes) {
          haptic.success();
          onRetime(newStart);
        }
      }
      dragY.setValue(0);
      setActive(false);
    }
  }

  const onResizeGesture = Animated.event([{ nativeEvent: { translationY: extraH } }], {
    useNativeDriver: false,
  });
  function onResizeState(e: HandlerStateChangeEvent<PanGestureHandlerEventPayload>) {
    const st = e.nativeEvent.state;
    if (st === State.END || st === State.CANCELLED || st === State.FAILED) {
      if (st === State.END && Math.abs(e.nativeEvent.translationY) > 4) {
        const deltaMin = e.nativeEvent.translationY / PX_PER_MIN;
        const newDur = clamp(
          snapTo(block.durationMinutes + deltaMin),
          MIN_BLOCK_MINUTES,
          DAY_MINUTES - block.startMinutes,
        );
        if (newDur !== block.durationMinutes) {
          haptic.success();
          onResize(newDur);
        }
      }
      extraH.setValue(0);
    }
  }

  return (
    <PanGestureHandler
      onGestureEvent={onBodyGesture}
      onHandlerStateChange={onBodyState}
      activeOffsetY={[-8, 8]}
      waitFor={resizeRef}
    >
      <Animated.View
        style={[
          styles.block,
          {
            top,
            height: animatedHeight,
            left: `${GUTTER_PCT + block.lane * laneWidthPct * contentPct}%`,
            width: `${laneWidthPct * contentPct - 1}%`,
            backgroundColor: color + (active ? '33' : '22'),
            borderColor: color,
            borderWidth: active ? 1.5 : StyleSheet.hairlineWidth,
            transform: [{ translateY: dragY }],
            zIndex: active ? 20 : 1,
            opacity: block.completed ? 0.55 : 1,
          },
        ]}
      >
        <View style={[styles.blockAccent, { backgroundColor: color }]} />
        <Pressable
          onPress={onPress}
          // Drawn to scale, so a short block is a short target. A bigger one would
          // cover the block beside it.
          hitSlop={0}
          style={styles.blockBody}
          accessibilityRole="button"
          accessibilityLabel={`${block.task.title}, ${formatDuration(block.durationMinutes)}. Drag to reschedule.`}
        >
          <Text
            variant="caption"
            numberOfLines={baseHeight > 34 ? 2 : 1}
            style={[
              { fontWeight: '600', color: theme.colors.text },
              block.completed && {
                textDecorationLine: 'line-through',
                color: theme.colors.textMuted,
              },
            ]}
          >
            {block.task.title}
          </Text>
          {baseHeight > 34 && (
            <Text variant="caption" color="textMuted">
              {formatDuration(block.durationMinutes)}
            </Text>
          )}
        </Pressable>
        {/* Resize handle. It spans the block's bottom 16px, more than half of
            a 30-minute block, so a tap that lands on it opens the task as a
            tap on the body does; only a drag resizes. As a plain view it took
            the tap and did nothing, and a short block could not be opened. */}
        <PanGestureHandler
          ref={resizeRef}
          onGestureEvent={onResizeGesture}
          onHandlerStateChange={onResizeState}
          activeOffsetY={[-4, 4]}
        >
          <Pressable
            onPress={onPress}
            hitSlop={0}
            style={styles.resizeHandle}
            accessible={false}
            importantForAccessibility="no-hide-descendants"
          >
            <View style={[styles.resizeBar, { backgroundColor: color }]} />
          </Pressable>
        </PanGestureHandler>
      </Animated.View>
    </PanGestureHandler>
  );
}

function formatHour(h: number): string {
  if (h === 0 || h === 24) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: spacing.sm, gap: spacing.sm },
  headerCenter: { flex: 1, alignItems: 'center' },
  todayBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dayNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  loadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  tray: { marginBottom: spacing.sm, gap: spacing['xs+'] },
  trayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: spacing['2xs'],
  },
  trayLabel: { marginLeft: spacing['2xs'] },
  trayRow: { gap: spacing.sm, paddingRight: spacing.sm, paddingBottom: spacing.xs },
  trayChip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    maxWidth: 220,
    paddingLeft: spacing['sm+'],
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  trayDot: { width: 7, height: 7, borderRadius: radius.xs },
  trayTitle: { flexShrink: 1 },
  gridScroll: { flex: 1 },
  gridScrollContent: { paddingBottom: spacing['5xl'] },
  grid: { position: 'relative' },
  hourRow: { position: 'absolute', left: 0, right: 0, height: HOUR_PX, flexDirection: 'row' },
  hourLabel: { width: GUTTER, marginTop: -6, textAlign: 'right', paddingRight: spacing.sm },
  hourLine: { flex: 1, height: StyleSheet.hairlineWidth },
  bandSteps: { flex: 1, marginTop: spacing['2xs'] },
  bandStep: {
    flexBasis: 0,
    minHeight: SEGMENT_MIN_PX,
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  routineBand: {
    position: 'absolute',
    left: `${GUTTER_PCT}%`,
    right: 0,
    borderRadius: radius.sm,
    borderLeftWidth: 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing['2xs'],
    justifyContent: 'center',
    overflow: 'hidden',
  },
  nowLine: {
    position: 'absolute',
    left: GUTTER - 6,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  nowDot: { width: 8, height: 8, borderRadius: radius.full },
  nowBar: { flex: 1, height: 1.5 },
  block: {
    position: 'absolute',
    borderRadius: radius.sm,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  blockAccent: { width: 3 },
  blockBody: {
    flex: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    gap: spacing['2xs'],
  },
  resizeHandle: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 16,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: spacing.xs,
  },
  resizeBar: { width: 28, height: 3, borderRadius: 2, opacity: 0.7 },
  dragPreview: {
    position: 'absolute',
    top: 0,
    left: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    maxWidth: 200,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1,
    zIndex: 100,
  },
  assignSheet: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
});
