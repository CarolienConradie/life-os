import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useHealthStore } from '@/store/healthStore';
import { useToday } from '@/store/todayStore';
import { buildHealthSeries, formatDuration, HEALTH_GROUPS, tallyWorkouts } from '@/utils';

import { HealthCard } from './HealthCard';

/** What Apple Health recorded, a group at a time (docs/health.md). */
export function HealthView({ windowDays, onSetUp }: { windowDays: number; onSetUp: () => void }) {
  const days = useHealthStore((s) => s.days);
  const loaded = useHealthStore((s) => s.loaded);
  const today = useToday();

  const groups = useMemo(() => {
    // Which figures exist depends on the watch: one it never measured has no row.
    const measured = new Set(Object.values(days).flatMap((day) => Object.keys(day.metrics)));
    return HEALTH_GROUPS.map(({ label, metrics }) => ({
      label,
      series: metrics
        .filter((metric) => measured.has(metric))
        .map((metric) => buildHealthSeries(days, metric, windowDays, today)),
    })).filter((group) => group.series.length > 0);
  }, [days, windowDays, today]);
  const workouts = useMemo(() => tallyWorkouts(days, windowDays, today), [days, windowDays, today]);

  if (!loaded) return <Skeleton height={240} radius={16} />;
  if (groups.length === 0 && workouts.length === 0) {
    return (
      <EmptyState
        icon="heart-outline"
        title="Nothing from Apple Health yet"
        message="Your sleep, steps and heart rate show here once your iPhone sends them."
        actionLabel="Connect Apple Health"
        onAction={onSetUp}
      />
    );
  }

  return (
    <View style={styles.groups}>
      {groups.map(({ label, series }) => (
        <View key={label} style={styles.group}>
          <Text variant="label" color="textMuted" heading={2}>
            {label}
          </Text>
          <HealthCard series={series} />
        </View>
      ))}
      {workouts.length > 0 && (
        <View style={styles.group}>
          <Text variant="label" color="textMuted" heading={2}>
            Workouts
          </Text>
          <Card padding={16}>
            {workouts.map(({ name, count, minutes }) => (
              <View key={name} style={styles.workout}>
                <Text variant="body" style={styles.name}>
                  {name}
                </Text>
                <Text variant="caption" color="textMuted">
                  {count} {count === 1 ? 'time' : 'times'}, {formatDuration(Math.round(minutes))} in
                  all
                </Text>
              </View>
            ))}
          </Card>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  groups: { gap: spacing['2xl'], marginBottom: spacing['2xl'] },
  group: { gap: spacing.md },
  workout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 40,
  },
  name: { flex: 1 },
});
