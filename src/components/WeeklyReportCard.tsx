import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useHabitsStore } from '@/store/habitsStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import { useWellnessStore } from '@/store/wellnessStore';
import { computeWeeklyReport } from '@/utils/weeklyReport';

import { Card } from './Card';
import { Text } from './Text';

function Delta({ value, label }: { value: number; label: string }) {
  const theme = useTheme();
  if (value === 0)
    return (
      <Text variant="caption" color="textMuted">
        {label} — no change
      </Text>
    );
  const up = value > 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      <Ionicons
        name={up ? 'arrow-up' : 'arrow-down'}
        size={11}
        color={up ? theme.colors.success : theme.colors.danger}
      />
      <Text
        variant="caption"
        style={{ color: up ? theme.colors.success : theme.colors.danger, fontWeight: '600' }}
      >
        {up ? '+' : ''}
        {value} {label}
      </Text>
    </View>
  );
}

function StatTile({
  icon,
  label,
  value,
  color,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string | number;
  color: string;
}) {
  const theme = useTheme();
  return (
    <View style={[tileStyles.tile, { backgroundColor: theme.colors.surfaceMuted }]}>
      <Ionicons name={icon} size={16} color={color} />
      <Text
        variant="caption"
        style={{ fontWeight: '700', color: theme.colors.text, marginTop: spacing['2xs'] }}
      >
        {value}
      </Text>
      <Text variant="caption" color="textMuted" style={{ fontSize: 10 }}>
        {label}
      </Text>
    </View>
  );
}

const tileStyles = StyleSheet.create({
  tile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing['sm+'],
    borderRadius: radius.sm,
    gap: spacing['2xs'],
  },
});

function formatDateRange(start: string, end: string): string {
  const fmt = (d: string) => {
    const date = new Date(`${d}T00:00:00`);
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };
  return `${fmt(start)} – ${fmt(end)}`;
}

interface WeeklyReportCardProps {
  onOpenReport?: () => void;
}

export function WeeklyReportCard({ onOpenReport }: WeeklyReportCardProps) {
  const theme = useTheme();
  const weeklyReviewDay = useSettingsStore((s) => s.weeklyReviewDay);
  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  const morning = useMorningStore((s) => s.entries);
  const reflections = useReflectionStore((s) => s.reflections);
  const checkIns = useWellnessStore((s) => s.checkIns);

  const report = useMemo(
    () =>
      computeWeeklyReport(
        tasks,
        habits,
        morning,
        reflections,
        checkIns,
        undefined,
        undefined,
        undefined,
        weeklyReviewDay,
      ),
    [tasks, habits, morning, reflections, checkIns, weeklyReviewDay],
  );

  const hasData =
    report.tasksCompleted > 0 ||
    report.habitsCompleted > 0 ||
    report.morningEntries > 0 ||
    report.reflectionsDone > 0;

  return (
    <Card padding={20}>
      <Pressable
        onPress={onOpenReport}
        accessibilityRole="button"
        accessibilityLabel="Open weekly report"
        style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }]}
      >
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: spacing.md,
          }}
        >
          <View>
            <Text variant="body" style={{ fontWeight: '700', color: theme.colors.text }}>
              Your Week
            </Text>
            <Text variant="caption" color="textMuted" style={{ fontSize: 11 }}>
              {formatDateRange(report.range.thisWeekStart, report.range.thisWeekEnd)}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
        </View>

        {hasData ? (
          <>
            <View
              style={{ flexDirection: 'row', gap: spacing['xs+'], marginBottom: spacing['sm+'] }}
            >
              <StatTile
                icon="checkmark-circle-outline"
                label="tasks done"
                value={report.tasksCompleted}
                color={theme.colors.info}
              />
              <StatTile
                icon="repeat-outline"
                label="habit days"
                value={report.habitDays}
                color={theme.colors.accent}
              />
              <StatTile
                icon="partly-sunny-outline"
                label="mornings"
                value={report.morningEntries}
                color={theme.colors.warning}
              />
              <StatTile
                icon="happy-outline"
                label="check-ins"
                value={report.wellnessCheckIns}
                color={theme.colors.success}
              />
            </View>

            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: spacing.sm,
                alignItems: 'center',
              }}
            >
              {report.tasksDelta !== 0 && <Delta value={report.tasksDelta} label="tasks" />}
              {report.moodAvg != null && (
                <Text variant="caption" color="textMuted">
                  Mood {report.moodAvg.toFixed(1)}
                  {report.moodAvgPrior != null && report.moodAvg !== report.moodAvgPrior && (
                    <Text
                      variant="caption"
                      color={report.moodAvg > report.moodAvgPrior ? 'success' : 'danger'}
                    >
                      {' '}
                      {report.moodAvg > report.moodAvgPrior ? '+' : ''}
                      {(report.moodAvg - (report.moodAvgPrior ?? 0)).toFixed(1)}
                    </Text>
                  )}
                </Text>
              )}
              {report.streakDays.gratitude > 1 && (
                <Text variant="caption" color="textMuted">
                  🔥 {report.streakDays.gratitude}d gratitude streak
                </Text>
              )}
            </View>
          </>
        ) : (
          <Text
            variant="caption"
            color="textMuted"
            style={{ fontStyle: 'italic', paddingVertical: spacing.xs }}
          >
            No data yet this week — start tracking to see your weekly summary here.
          </Text>
        )}
      </Pressable>
    </Card>
  );
}
