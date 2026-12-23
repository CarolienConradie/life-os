import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { Pressable } from '@/components/Pressable';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import {
  activeRoutineType,
  fallbackRoutineTypeMeta,
  ROUTINE_TYPES,
  type RoutineTypeMeta,
} from '@/constants/routines';
import { radius, spacing } from '@/constants/theme';
import { RoutineCard } from '@/features';
import { RoutineActionsSheet } from '@/features/routines/RoutineActionsSheet';
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { selectActiveRoutines, useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useToday } from '@/store/todayStore';
import { DAY_UNDO_ICON, useUndoStore } from '@/store/undoStore';
import { logTap } from '@/store/usageLog';
import type { Routine, RoutineType } from '@/types';
import { animateLayout, type RoutineDayState, routineDayState } from '@/utils';
import { readableOn } from '@/utils/color';

type Nav = NativeStackNavigationProp<AppStackParamList>;

export function RoutinesScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  // Subscribe to the calendar day so the routine list re-renders at midnight and
  // `selectActiveRoutines` re-applies its daily reset.
  const today = useToday();
  const routines = useRoutinesStore(selectActiveRoutines);
  const toggleStep = useRoutinesStore((s) => s.toggleStep);
  const skipStep = useRoutinesStore((s) => s.skipStep);
  const toggleEssentialsOnly = useRoutinesStore((s) => s.toggleEssentialsOnly);
  const skipToday = useRoutinesStore((s) => s.skipToday);
  const unskipToday = useRoutinesStore((s) => s.unskipToday);
  const swapToday = useRoutinesStore((s) => s.swapToday);
  const unswapToday = useRoutinesStore((s) => s.unswapToday);
  const unstopToday = useRoutinesStore((s) => s.unstopToday);
  const remove = useRoutinesStore((s) => s.remove);
  const restore = useRoutinesStore((s) => s.restore);
  const pushUndo = useUndoStore((s) => s.push);
  const customTypes = useSettingsStore((s) => s.customRoutineTypes);
  const routineDensity = useSettingsStore((s) => s.routineDensity);
  const setRoutineDensity = useSettingsStore((s) => s.setRoutineDensity);
  const compact = routineDensity === 'compact';
  const [showNotToday, setShowNotToday] = useState(false);
  const [menuFor, setMenuFor] = useState<Routine | null>(null);

  const days = useMemo(() => {
    const map = new Map<string, RoutineDayState>();
    for (const r of routines) map.set(r.id, routineDayState(r, routines, today));
    return map;
  }, [routines, today]);

  // Today's routines lead, grouped by type. A routine whose days don't include
  // today is folded away below: it used to sit among them offering "Skip
  // today", and skipping a day it was never due wrote a skip into its history.
  const notToday = useMemo(
    () => routines.filter((r) => !days.get(r.id)?.due && !r.onDemand),
    [routines, days],
  );
  // No day of their own: always to hand, since being chosen is how they run.
  // One standing in today is due, and sits with today's.
  const onDemand = useMemo(
    () => routines.filter((r) => !days.get(r.id)?.due && r.onDemand),
    [routines, days],
  );

  const byType = useMemo(() => {
    const map = new Map<RoutineType, Routine[]>();
    for (const r of routines) {
      if (!days.get(r.id)?.due) continue;
      const list = map.get(r.type) ?? [];
      list.push(r);
      map.set(r.type, list);
    }
    return map;
  }, [routines, days]);

  /**
   * Every type that needs a group header: the built-ins, the user's custom
   * types, and, crucially, any type a routine actually carries that neither
   * list knows about. Custom types live in device-local settings while routines
   * sync across devices, so a routine created on the phone under a custom type
   * arrives on the desktop with a type id the desktop has never seen. Without
   * this last pass those routines rendered nowhere at all.
   */
  const allTypes = useMemo<RoutineTypeMeta[]>(() => {
    const metas: RoutineTypeMeta[] = [
      ...ROUTINE_TYPES,
      ...customTypes.map((c) => ({
        id: c.id,
        label: c.label,
        description: 'Custom routine',
        icon: c.icon,
        color: c.color,
        window: '',
      })),
    ];
    const known = new Set(metas.map((m) => m.id));
    for (const type of byType.keys()) {
      if (!known.has(type)) {
        metas.push(fallbackRoutineTypeMeta(type));
        known.add(type);
      }
    }
    return metas;
  }, [customTypes, byType]);

  function confirmDelete(routine: Routine) {
    // Optimistic delete: the toast gives a 5s window to undo.
    void remove(routine.id);
    pushUndo(`Deleted "${routine.name}"`, () => {
      void restore(routine);
    });
  }

  function skip(routine: Routine) {
    void skipToday(routine.id);
    pushUndo(
      `Skipped ${routine.name} for today`,
      () => void unskipToday(routine.id),
      undefined,
      DAY_UNDO_ICON,
    );
  }

  /** Plan B from the card: recorded as a swap before the player opens, the same
   *  as from the player or Today: navigating alone left the day's plan
   *  showing this routine still waiting while the other one ran. */
  function swapForBackup(routine: Routine, backup: Routine) {
    void swapToday(routine.id, backup.id).then(() => {
      navigation.navigate('RoutinePlayer', { routineId: backup.id });
      pushUndo(
        `Running ${backup.name} instead of ${routine.name}`,
        () => void unswapToday(routine.id),
        undefined,
        DAY_UNDO_ICON,
      );
    });
  }

  function undoDay(routine: Routine, day: RoutineDayState) {
    animateLayout();
    if (day.status === 'skipped') void unskipToday(routine.id);
    else if (day.status === 'replaced') void unswapToday(routine.id);
    else if (day.status === 'stopped') void unstopToday(routine.id);
  }

  function renderCard(routine: Routine, opts: { offDay?: boolean } = {}) {
    const day = days.get(routine.id) ?? routineDayState(routine, routines, today);
    const backup = routine.backupRoutineId
      ? routines.find((r) => r.id === routine.backupRoutineId)
      : undefined;
    return (
      <RoutineCard
        key={routine.id}
        routine={routine}
        day={day}
        onToggleStep={(stepId) => {
          if (!routine.completedStepIds.includes(stepId)) logTap('routine.step.done');
          animateLayout();
          toggleStep(routine.id, stepId);
        }}
        onSkipStep={(stepId) => {
          if (!routine.skippedStepIds?.includes(stepId)) logTap('routine.step.skip');
          animateLayout();
          skipStep(routine.id, stepId);
        }}
        onToggleEssentials={
          opts.offDay
            ? undefined
            : () => {
                animateLayout();
                toggleEssentialsOnly(routine.id);
              }
        }
        backupName={opts.offDay ? undefined : backup?.name}
        onSwapBackup={!opts.offDay && backup ? () => swapForBackup(routine, backup) : undefined}
        onUndoDay={() => undoDay(routine, day)}
        onOpen={() => navigation.navigate('RoutinePlayer', { routineId: routine.id })}
        onMore={() => setMenuFor(routine)}
        onOpenDetail={() => navigation.navigate('RoutineDetail', { routineId: routine.id })}
        onSkip={opts.offDay ? undefined : () => skip(routine)}
        compact={compact || opts.offDay}
      />
    );
  }

  const nowType = activeRoutineType();

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="title" heading={1}>
            Routines
          </Text>
        </View>
        {routines.length > 0 && (
          <Pressable
            onPress={() => setRoutineDensity(compact ? 'detailed' : 'compact')}
            style={styles.densityBtn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityState={{ selected: !compact }}
            aria-pressed={!compact}
            accessibilityLabel={compact ? 'Show routine steps' : 'Hide routine steps'}
          >
            <Ionicons
              name={compact ? 'list-outline' : 'reorder-two-outline'}
              size={20}
              color={theme.colors.textMuted}
            />
          </Pressable>
        )}
        <Pressable
          onPress={() => navigation.navigate('RoutineBuilder')}
          style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
          accessibilityRole="button"
          accessibilityLabel="Create routine"
        >
          <Ionicons name="add" size={24} color={theme.colors.onPrimary} />
        </Pressable>
      </View>

      {routines.length === 0 ? (
        <EmptyState
          icon="time-outline"
          title="No routines yet"
          message="A morning reset, a wind-down before bed: small steps in the same order each time."
          actionLabel="Create a routine"
          onAction={() => navigation.navigate('RoutineBuilder')}
        />
      ) : (
        <View style={styles.groups}>
          {allTypes.map((meta) => {
            const items = byType.get(meta.id) ?? [];
            if (items.length === 0) return null;
            const isNow = meta.id === nowType;
            return (
              <View key={meta.id} style={styles.group}>
                <View style={styles.groupHeader}>
                  <Ionicons
                    name={meta.icon as keyof typeof Ionicons.glyphMap}
                    size={15}
                    color={isNow ? meta.color : theme.colors.textMuted}
                  />
                  <Text variant="label" color={isNow ? 'text' : 'textMuted'}>
                    {meta.label}
                  </Text>
                  {isNow && (
                    <View style={[styles.nowBadge, { backgroundColor: meta.color }]}>
                      <Text
                        variant="caption"
                        style={[
                          styles.nowText,
                          { color: readableOn(meta.color, theme.colors.onPrimary) },
                        ]}
                      >
                        Now
                      </Text>
                    </View>
                  )}
                  <Text variant="caption" color="textMuted" style={{ marginLeft: 'auto' }}>
                    {meta.window}
                  </Text>
                </View>

                <View style={styles.groupItems}>{items.map((routine) => renderCard(routine))}</View>
              </View>
            );
          })}
          {byType.size === 0 && (
            <Text variant="body" color="textMuted">
              Nothing scheduled today.
            </Text>
          )}
          {onDemand.length > 0 && (
            <View style={styles.group}>
              <View style={styles.onDemandHead}>
                <Ionicons name="hand-left-outline" size={14} color={theme.colors.textMuted} />
                <Text variant="label" color="textMuted">
                  On demand
                </Text>
                <Text variant="caption" color="textMuted" style={styles.onDemandHint}>
                  when you choose, or as a Plan B
                </Text>
              </View>
              <View style={styles.groupItems}>
                {onDemand.map((routine) => renderCard(routine, { offDay: true }))}
              </View>
            </View>
          )}
          {notToday.length > 0 && (
            <View style={styles.group}>
              <Pressable
                onPress={() => {
                  animateLayout();
                  setShowNotToday((v) => !v);
                }}
                accessibilityRole="button"
                accessibilityState={{ expanded: showNotToday }}
                aria-expanded={showNotToday}
                style={styles.notTodayToggle}
              >
                <Text variant="caption" color="textMuted">
                  {`Not today (${notToday.length})`}
                </Text>
                <Ionicons
                  name={showNotToday ? 'chevron-up' : 'chevron-down'}
                  size={14}
                  color={theme.colors.textMuted}
                />
              </Pressable>
              {showNotToday && (
                <View style={styles.groupItems}>
                  {notToday.map((routine) => renderCard(routine, { offDay: true }))}
                </View>
              )}
            </View>
          )}
        </View>
      )}

      <RoutineActionsSheet
        routine={menuFor}
        onClose={() => setMenuFor(null)}
        onEdit={(r) => navigation.navigate('RoutineBuilder', { routineId: r.id })}
        onDuplicate={(r) => navigation.navigate('RoutineBuilder', { duplicateOf: r.id })}
        onDelete={confirmDelete}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    marginBottom: spacing.lg,
  },
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  densityBtn: { padding: spacing.sm, marginRight: spacing.xs },
  groups: { gap: spacing['2xl'] },
  group: { gap: spacing.md },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    marginLeft: spacing['2xs'],
  },
  nowBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing['2xs'],
    borderRadius: radius.full,
  },
  nowText: { fontWeight: '700', fontSize: 10 },
  groupItems: { gap: spacing.md },
  onDemandHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  onDemandHint: { flexShrink: 1 },
  notTodayToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    marginLeft: spacing['2xs'],
  },
});
