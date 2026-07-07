import React, { useMemo } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { RoutineCard } from '@/features';
import { useTheme } from '@/hooks/useTheme';
import { useRoutinesStore, selectActiveRoutines } from '@/store/routinesStore';
import { useSettingsStore } from '@/store/settingsStore';
import { ROUTINE_TYPES, activeRoutineType, type RoutineTypeMeta } from '@/constants/routines';
import { animateLayout } from '@/utils';
import type { Routine, RoutineType } from '@/types';
import type { AppStackParamList } from '@/navigation/types';

type Nav = NativeStackNavigationProp<AppStackParamList>;

export function RoutinesScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const routines = useRoutinesStore(selectActiveRoutines);
  const toggleStep = useRoutinesStore((s) => s.toggleStep);
  const skipToday = useRoutinesStore((s) => s.skipToday);
  const remove = useRoutinesStore((s) => s.remove);
  const customTypes = useSettingsStore((s) => s.customRoutineTypes);

  const allTypes = useMemo<RoutineTypeMeta[]>(
    () => [
      ...ROUTINE_TYPES,
      ...customTypes.map((c) => ({
        id: c.id,
        label: c.label,
        description: 'Custom routine',
        icon: c.icon,
        color: c.color,
        window: '',
      })),
    ],
    [customTypes]
  );

  function confirmDelete(routine: Routine) {
    if (Platform.OS === 'web') {
      // eslint-disable-next-line no-alert
      if (window.confirm(`Remove "${routine.name}"? This cannot be undone.`)) {
        remove(routine.id);
      }
      return;
    }
    Alert.alert(
      'Delete routine',
      `Remove "${routine.name}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => remove(routine.id) },
      ]
    );
  }
  const nowType = activeRoutineType();

  const byType = useMemo(() => {
    const map = new Map<RoutineType, Routine[]>();
    for (const r of routines) {
      const list = map.get(r.type) ?? [];
      list.push(r);
      map.set(r.type, list);
    }
    return map;
  }, [routines]);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="title">Routines</Text>
          <Text variant="body" color="textMuted">
            {routines.length ? 'Anchors for your day' : 'Shape your day'}
          </Text>
        </View>
        <Pressable
          onPress={() => navigation.navigate('RoutineBuilder')}
          style={[styles.addBtn, { backgroundColor: theme.colors.primary }]}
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
                      <Text variant="caption" style={styles.nowText}>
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
                      onOpen={() => navigation.navigate('RoutinePlayer', { routineId: routine.id })}
                      onEdit={() => navigation.navigate('RoutineBuilder', { routineId: routine.id })}
                      onSkip={() => skipToday(routine.id)}
                      onDelete={() => confirmDelete(routine)}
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
    paddingTop: 12,
    marginBottom: 16,
  },
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groups: { gap: 24 },
  group: { gap: 12 },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 2 },
  nowBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  nowText: { color: '#FFFFFF', fontWeight: '700', fontSize: 10 },
  groupItems: { gap: 12 },
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
