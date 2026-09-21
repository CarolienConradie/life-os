import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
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
import { useTheme } from '@/hooks/useTheme';
import type { AppStackParamList } from '@/navigation/types';
import { selectActiveRoutines, useRoutinesStore } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useToday } from '@/store/todayStore';
import { useUndoStore } from '@/store/undoStore';
import type { Routine, RoutineType } from '@/types';
import { animateLayout } from '@/utils';

type Nav = NativeStackNavigationProp<AppStackParamList>;

export function RoutinesScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  // Subscribe to the calendar day so the routine list re-renders at midnight and
  // `selectActiveRoutines` re-applies its daily reset.
  useToday();
  const routines = useRoutinesStore(selectActiveRoutines);
  const toggleStep = useRoutinesStore((s) => s.toggleStep);
  const skipStep = useRoutinesStore((s) => s.skipStep);
  const toggleEssentialsOnly = useRoutinesStore((s) => s.toggleEssentialsOnly);
  const skipToday = useRoutinesStore((s) => s.skipToday);
  const remove = useRoutinesStore((s) => s.remove);
  const restore = useRoutinesStore((s) => s.restore);
  const pushUndo = useUndoStore((s) => s.push);
  const customTypes = useSettingsStore((s) => s.customRoutineTypes);
  const routineDensity = useSettingsStore((s) => s.routineDensity);
  const setRoutineDensity = useSettingsStore((s) => s.setRoutineDensity);
  const compact = routineDensity === 'compact';

  const byType = useMemo(() => {
    const map = new Map<RoutineType, Routine[]>();
    for (const r of routines) {
      const list = map.get(r.type) ?? [];
      list.push(r);
      map.set(r.type, list);
    }
    return map;
  }, [routines]);

  /**
   * Every type that needs a group header: the built-ins, the user's custom
   * types, and — crucially — any type a routine actually carries that neither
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
    // Optimistic delete — the toast gives a 5s window to undo.
    void remove(routine.id);
    pushUndo(`Deleted "${routine.name}"`, () => {
      void restore(routine);
    });
  }
  const nowType = activeRoutineType();

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="title">Routines</Text>
          <Text variant="body" color="textMuted">
            {routines.length ? 'Anchors for your day' : 'Shape your day'}
          </Text>
        </View>
        {routines.length > 0 && (
          <Pressable
            onPress={() => setRoutineDensity(compact ? 'detailed' : 'compact')}
            style={styles.densityBtn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityState={{ selected: !compact }}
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
          message="A morning reset, a wind-down before bed — sequences of small steps that carry you through the day."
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
                        style={[styles.nowText, { color: theme.colors.onPrimary }]}
                      >
                        Now
                      </Text>
                    </View>
                  )}
                  <Text variant="caption" color="textFaint" style={{ marginLeft: 'auto' }}>
                    {meta.window}
                  </Text>
                </View>

                <View style={styles.groupItems}>
                  {items.map((routine) => (
                    <RoutineCard
                      key={routine.id}
                      routine={routine}
                      onToggleStep={(stepId) => {
                        animateLayout();
                        toggleStep(routine.id, stepId);
                      }}
                      onSkipStep={(stepId) => {
                        animateLayout();
                        skipStep(routine.id, stepId);
                      }}
                      onToggleEssentials={() => {
                        animateLayout();
                        toggleEssentialsOnly(routine.id);
                      }}
                      backupName={
                        routine.backupRoutineId
                          ? routines.find((r) => r.id === routine.backupRoutineId)?.name
                          : undefined
                      }
                      onSwapBackup={
                        routine.backupRoutineId
                          ? () =>
                              navigation.navigate('RoutinePlayer', {
                                routineId: routine.backupRoutineId!,
                              })
                          : undefined
                      }
                      onOpen={() => navigation.navigate('RoutinePlayer', { routineId: routine.id })}
                      onEdit={() =>
                        navigation.navigate('RoutineBuilder', { routineId: routine.id })
                      }
                      onSkip={() => skipToday(routine.id)}
                      onDelete={() => confirmDelete(routine)}
                      compact={compact}
                    />
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      )}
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
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
});
