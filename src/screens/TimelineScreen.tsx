import { Ionicons } from '@expo/vector-icons';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  type HandlerStateChangeEvent,
  PanGestureHandler,
  type PanGestureHandlerEventPayload,
  State,
} from 'react-native-gesture-handler';

import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { TimePicker } from '@/components/TimePicker';
import { CATEGORY_BY_ID } from '@/constants/tasks';
import { routineAgendaTime } from '@/features/today/agenda';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { selectActiveRoutines, useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useToday } from '@/store/todayStore';
import type { Routine, Task } from '@/types';
import {
  addDays,
  buildDayTimeline,
  formatDuration,
  formatLongDate,
  haptic,
  minutesOfDay,
  type TimelineBlock,
  timeOfMinutes,
} from '@/utils';

type TimelineRoute = RouteProp<AppStackParamList, 'Timeline'>;
type Nav = NativeStackNavigationProp<AppStackParamList>;

const PX_PER_MIN = 1; // 60px per hour
const GUTTER = 52;
const HOUR_PX = 60 * PX_PER_MIN;
/** Minimum rendered block height so a short task stays readable/tappable. */
const MIN_RENDER_MIN = 22;
/** Drag snaps to this grid, in minutes. */
const SNAP = 15;
const DAY_MINUTES = 24 * 60;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const snapTo = (minutes: number) => Math.round(minutes / SNAP) * SNAP;

/** Representative reference band for a routine on the grid (read-only). */
interface RoutineBand {
  routine: Routine;
  startMinutes: number;
  durationMinutes: number;
}

function routineDuration(r: Routine): number {
  if (r.durationMinutes) return r.durationMinutes;
  const stepSum = r.steps.reduce((s, step) => s + (step.durationMinutes ?? 0), 0);
  return stepSum > 0 ? stepSum : 45;
}

export function TimelineScreen() {
  const theme = useTheme();
  const nav = useNavigation<Nav>();
  const route = useRoute<TimelineRoute>();
  const todayStr = useToday();

  const [date, setDate] = useState(route.params?.date ?? todayStr);
  const [assignTask, setAssignTask] = useState<Task | null>(null);

  const tasks = useTasksStore((s) => s.tasks);
  const update = useTasksStore((s) => s.update);
  const routines = useRoutinesStore(selectActiveRoutines);
  const customCats = useSettingsStore((s) => s.customTaskCategories);

  const { blocks, unscheduled } = useMemo(() => buildDayTimeline(tasks, date), [tasks, date]);

  // Routines that apply on the viewed weekday, placed by their representative time.
  const routineBands = useMemo<RoutineBand[]>(() => {
    const weekday = new Date(`${date}T00:00:00`).getDay();
    const bands: RoutineBand[] = [];
    for (const r of routines) {
      if (r.days.length > 0 && !r.days.includes(weekday)) continue;
      if (r.steps.length === 0) continue;
      const start = minutesOfDay(routineAgendaTime(r));
      if (start === null) continue;
      bands.push({ routine: r, startMinutes: start, durationMinutes: routineDuration(r) });
    }
    return bands;
  }, [routines, date]);

  // Grid window: 7am–10pm by default, widened to include every placed item.
  const { startHour, endHour } = useMemo(() => {
    let minM = 7 * 60;
    let maxM = 22 * 60;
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
  }, [blocks, routineBands]);

  const startMin = startHour * 60;
  const gridHeight = (endHour - startHour) * HOUR_PX;
  const topFor = (minutes: number) => (minutes - startMin) * PX_PER_MIN;

  const isToday = date === todayStr;
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const showNow = isToday && nowMinutes >= startMin && nowMinutes <= endHour * 60;

  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);

  function catColor(task: Task): string {
    return (
      CATEGORY_BY_ID[task.category]?.color ??
      customCats.find((c) => c.id === task.category)?.color ??
      theme.colors.textMuted
    );
  }

  function shiftDay(delta: number) {
    setDate((d) => addDays(d, delta));
  }

  function onAssignTime(time: string | undefined) {
    if (assignTask && time) {
      void update(assignTask.id, { dueDate: date, dueTime: time });
    }
    setAssignTask(null);
  }

  const scheduledMinutes = blocks.reduce((s, b) => s + b.durationMinutes, 0);

  return (
    <Screen scroll>
      {/* Header */}
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={() => nav.goBack()} />
        <View style={styles.headerCenter}>
          <Text variant="heading">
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
        />
        <Text variant="body" color="textSecondary">
          {formatLongDate(new Date(`${date}T00:00:00`))}
        </Text>
        <IconButton
          icon="chevron-forward-outline"
          tone="soft"
          size={18}
          onPress={() => shiftDay(1)}
        />
      </View>

      {/* Unscheduled tray */}
      {unscheduled.length > 0 && (
        <View style={styles.tray}>
          <Text variant="label" color="textMuted" style={styles.trayLabel}>
            Unscheduled · {unscheduled.length}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.trayRow}
          >
            {unscheduled.map((t) => (
              <Pressable
                key={t.id}
                onPress={() => setAssignTask(t)}
                accessibilityRole="button"
                accessibilityLabel={`Schedule ${t.title}`}
                style={({ pressed }) => [
                  styles.trayChip,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <View style={[styles.trayDot, { backgroundColor: catColor(t) }]} />
                <Text variant="caption" numberOfLines={1} style={styles.trayTitle}>
                  {t.title}
                </Text>
                {t.estimateMinutes ? (
                  <Text variant="caption" color="textFaint">
                    {formatDuration(t.estimateMinutes)}
                  </Text>
                ) : null}
                <Ionicons name="add" size={14} color={theme.colors.textMuted} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Grid */}
      <View style={[styles.grid, { height: gridHeight }]}>
        {/* Hour lines + labels */}
        {hours.map((h, i) => (
          <View key={h} style={[styles.hourRow, { top: i * HOUR_PX }]}>
            <Text variant="caption" color="textFaint" style={styles.hourLabel}>
              {formatHour(h)}
            </Text>
            <View style={[styles.hourLine, { backgroundColor: theme.colors.borderSoft }]} />
          </View>
        ))}

        {/* Routine reference bands (read-only, behind tasks) */}
        {routineBands.map((band) => (
          <View
            key={`routine-${band.routine.id}`}
            style={[
              styles.routineBand,
              {
                top: topFor(band.startMinutes),
                height: Math.max(MIN_RENDER_MIN, band.durationMinutes) * PX_PER_MIN,
                backgroundColor: theme.colors.accentSoft,
                borderColor: theme.colors.accent,
              },
            ]}
            pointerEvents="none"
          >
            <Text
              variant="caption"
              color="accentDeep"
              numberOfLines={1}
              style={{ fontWeight: '600' }}
            >
              {band.routine.name}
            </Text>
          </View>
        ))}

        {/* Now line */}
        {showNow && (
          <View style={[styles.nowLine, { top: topFor(nowMinutes) }]} pointerEvents="none">
            <View style={[styles.nowDot, { backgroundColor: theme.colors.danger }]} />
            <View style={[styles.nowBar, { backgroundColor: theme.colors.danger }]} />
          </View>
        )}

        {/* Task blocks */}
        {blocks.map((block) => (
          <TaskBlockView
            key={block.key}
            block={block}
            top={topFor(block.startMinutes)}
            color={catColor(block.task)}
            onPress={() => nav.navigate('TaskDetail', { taskId: block.task.id })}
            onRetime={(startMinutes) =>
              void update(block.task.id, { dueDate: date, dueTime: timeOfMinutes(startMinutes) })
            }
          />
        ))}
      </View>

      {/* Assign-time sheet */}
      <SheetOrModal
        visible={!!assignTask}
        onClose={() => setAssignTask(null)}
        title={assignTask ? `Schedule “${assignTask.title}”` : 'Schedule'}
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
    </Screen>
  );
}

function TaskBlockView({
  block,
  top,
  color,
  onPress,
  onRetime,
}: {
  block: TimelineBlock;
  top: number;
  color: string;
  onPress: () => void;
  onRetime: (startMinutes: number) => void;
}) {
  const theme = useTheme();
  const dragY = useRef(new Animated.Value(0)).current;
  const [active, setActive] = useState(false);

  const laneWidthPct = 100 / block.laneCount;
  const contentPct = (100 - GUTTER_PCT) / 100;
  const height = Math.max(MIN_RENDER_MIN, block.durationMinutes) * PX_PER_MIN;

  const onGesture = Animated.event([{ nativeEvent: { translationY: dragY } }], {
    useNativeDriver: false,
  });
  function onStateChange(e: HandlerStateChangeEvent<PanGestureHandlerEventPayload>) {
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

  return (
    <PanGestureHandler
      onGestureEvent={onGesture}
      onHandlerStateChange={onStateChange}
      activeOffsetY={[-8, 8]}
    >
      <Animated.View
        style={[
          styles.block,
          {
            top,
            height,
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
          style={styles.blockBody}
          accessibilityRole="button"
          accessibilityLabel={`${block.task.title}, ${formatDuration(block.durationMinutes)}. Drag to reschedule.`}
        >
          <Text
            variant="caption"
            numberOfLines={height > 34 ? 2 : 1}
            style={[
              { fontWeight: '600', color: theme.colors.text },
              block.completed && {
                textDecorationLine: 'line-through',
                color: theme.colors.textFaint,
              },
            ]}
          >
            {block.task.title}
          </Text>
          {height > 34 && (
            <Text variant="caption" color="textFaint">
              {formatDuration(block.durationMinutes)}
            </Text>
          )}
        </Pressable>
      </Animated.View>
    </PanGestureHandler>
  );
}

/** Gutter width expressed as a % of grid width, so lane maths can use % widths. */
const GUTTER_PCT = 14;

function formatHour(h: number): string {
  if (h === 0 || h === 24) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 8,
    gap: 8,
  },
  headerCenter: { flex: 1, alignItems: 'center' },
  todayBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dayNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  tray: { marginBottom: 12, gap: 6 },
  trayLabel: { marginLeft: 2 },
  trayRow: { gap: 8, paddingRight: 8 },
  trayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 200,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  trayDot: { width: 7, height: 7, borderRadius: 4 },
  trayTitle: { flexShrink: 1 },
  grid: { position: 'relative', marginBottom: 24 },
  hourRow: { position: 'absolute', left: 0, right: 0, height: HOUR_PX, flexDirection: 'row' },
  hourLabel: { width: GUTTER, marginTop: -6, textAlign: 'right', paddingRight: 8 },
  hourLine: { flex: 1, height: StyleSheet.hairlineWidth, marginTop: 0 },
  routineBand: {
    position: 'absolute',
    left: `${GUTTER_PCT}%`,
    right: 0,
    borderRadius: 8,
    borderLeftWidth: 2,
    paddingHorizontal: 8,
    paddingVertical: 2,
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
  nowDot: { width: 8, height: 8, borderRadius: 4 },
  nowBar: { flex: 1, height: 1.5 },
  block: {
    position: 'absolute',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  blockAccent: { width: 3 },
  blockBody: { flex: 1, paddingHorizontal: 8, paddingVertical: 4, gap: 1 },
  assignSheet: { paddingHorizontal: 20, paddingBottom: 20 },
});
