import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Divider } from '@/components/Divider';
import { IconButton } from '@/components/IconButton';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { TrendChart } from '@/components/TrendChart';
import { GOAL_HORIZON_LABEL } from '@/constants/goals';
import { radius, spacing } from '@/constants/theme';
import { LifeAlignmentCard } from '@/features/analytics/LifeAlignmentCard';
import { useInsights } from '@/hooks/useInsights';
import { useTheme } from '@/hooks/useTheme';
import type { RetiredScreenParamList } from '@/navigation/types';
import { useGoalsStore } from '@/store/goalsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTasksStore } from '@/store/tasksStore';
import {
  addDays,
  formatDate,
  reviewCadence,
  rolledUpProgress,
  shortWeekday,
  todayISO,
} from '@/utils';

const DAY_LABELS = Array.from({ length: 7 }, (_, i) =>
  shortWeekday(addDays(todayISO(), -6 + i)).charAt(0),
);

export function WeeklyReviewScreen() {
  const theme = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RetiredScreenParamList>>();
  const { gratitude, affirmations, weekly, insights, alignment } = useInsights();

  const lastWeeklyReviewAt = useSettingsStore((s) => s.lastWeeklyReviewAt);
  const lastQuarterlyReviewAt = useSettingsStore((s) => s.lastQuarterlyReviewAt);
  const markWeeklyReviewed = useSettingsStore((s) => s.markWeeklyReviewed);
  const markQuarterlyReviewed = useSettingsStore((s) => s.markQuarterlyReviewed);

  const goals = useGoalsStore((s) => s.goals);
  const tasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);

  const cadence = reviewCadence({ lastWeeklyReviewAt, lastQuarterlyReviewAt });

  // Active goals, most-progressed first — the bigger picture, scored live.
  const activeGoals = goals
    .filter((g) => g.status === 'active')
    .map((g) => ({ goal: g, progress: rolledUpProgress(g, goals, tasks, habits) }))
    .sort((a, b) => b.progress - a.progress)
    .slice(0, 5);

  const rangeLabel = `${formatDate(addDays(todayISO(), -6))} – ${formatDate(todayISO())}`;

  function completeWeekly() {
    markWeeklyReviewed();
    navigation.goBack();
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <View style={styles.headerTitles}>
          <Text variant="title">Weekly review</Text>
          <Text variant="caption" color="textMuted">
            {rangeLabel}
          </Text>
          {cadence.quarterlyDue && (
            <View style={styles.quarterChip}>
              <Chip label={`New quarter · ${cadence.quarterLabel}`} />
            </View>
          )}
        </View>
        <View style={{ width: 40 }} />
      </View>

      {/* Section 1 — Emotional pattern */}
      <SectionTitle index={1} title="Emotional pattern" />
      <Card padding={18} style={styles.card}>
        <TrendRow
          label="Mood"
          values={weekly.moodTrend}
          avg={weekly.moodAvg}
          delta={weekly.moodDelta}
          color={theme.colors.accent}
          higherIsBetter
        />
        <Divider spacing={16} />
        <TrendRow
          label="Stress"
          values={weekly.stressTrend}
          avg={weekly.stressAvg}
          delta={weekly.stressDelta}
          color={theme.colors.warning}
          higherIsBetter={false}
        />
      </Card>

      {/* Section 2 — Mindset consistency */}
      <SectionTitle index={2} title="Mindset consistency" />
      <Card padding={18} style={styles.card}>
        <MetricBar
          label="Gratitude"
          ratio={weekly.gratitudeConsistency}
          caption={`${Math.round(weekly.gratitudeConsistency * 7)}/7 days`}
        />
        <MetricBar
          label="Affirmations"
          ratio={weekly.affirmationConsistency}
          caption={`${Math.round(weekly.affirmationConsistency * 7)}/7 days`}
        />
        <MetricBar
          label="Intention alignment"
          ratio={weekly.intentionAlignment ?? 0}
          caption={
            weekly.intentionAlignment != null
              ? `${Math.round(weekly.intentionAlignment * 100)}%`
              : 'No data'
          }
          muted={weekly.intentionAlignment == null}
        />
      </Card>

      {/* Gratitude continuity */}
      <Card padding={18} style={styles.card}>
        <View style={styles.subHead}>
          <Ionicons name="leaf-outline" size={16} color={theme.colors.accent} />
          <Text variant="subheading">Gratitude continuity</Text>
        </View>
        <View style={styles.streakRow}>
          <StatChip
            icon="flame-outline"
            value={`${gratitude.streak}`}
            label={`day${gratitude.streak === 1 ? '' : 's'} streak`}
          />
          <StatChip icon="albums-outline" value={`${gratitude.totalItems}`} label="things noted" />
        </View>
        {gratitude.themes.length > 0 ? (
          <View style={styles.themes}>
            <Text variant="caption" color="textMuted" style={styles.themesLabel}>
              Recurring themes
            </Text>
            <View style={styles.chips}>
              {gratitude.themes.map((t) => (
                <Chip key={t.theme} label={`${t.theme} · ${t.count}`} />
              ))}
            </View>
          </View>
        ) : (
          <Text variant="caption" color="textFaint" style={styles.themesLabel}>
            Themes appear as you note more gratitude.
          </Text>
        )}
      </Card>

      {/* Affirmation tracking */}
      <Card padding={18} style={styles.card}>
        <View style={styles.subHead}>
          <Ionicons name="sparkles-outline" size={16} color={theme.colors.accentDeep} />
          <Text variant="subheading">Affirmations</Text>
        </View>
        <View style={styles.streakRow}>
          <StatChip icon="flame-outline" value={`${affirmations.streak}`} label="day streak" />
          <StatChip icon="create-outline" value={`${affirmations.customCount}`} label="custom" />
        </View>
        {affirmations.themeInsight && (
          <View style={[styles.insightLine, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="bulb-outline" size={15} color={theme.colors.accentDeep} />
            <Text variant="caption" color="accentDeep" style={{ flex: 1 }}>
              {affirmations.themeInsight}
            </Text>
          </View>
        )}
        {affirmations.mostUsed.length > 0 && (
          <View style={styles.mostUsed}>
            <Text variant="caption" color="textMuted" style={styles.themesLabel}>
              Most used
            </Text>
            {affirmations.mostUsed.slice(0, 3).map((a) => (
              <View key={a.text} style={styles.usedRow}>
                <Text variant="caption" color="textSecondary" numberOfLines={1} style={{ flex: 1 }}>
                  “{a.text}”
                </Text>
                <Text variant="caption" color="textFaint">
                  ×{a.count}
                </Text>
              </View>
            ))}
          </View>
        )}
      </Card>

      {/* Section 3 — Behaviour alignment */}
      <SectionTitle index={3} title="Behaviour alignment" />
      <Card padding={18} style={styles.card}>
        <BehaviourTrend
          label="Tasks completed"
          values={weekly.tasksTrend}
          summary={String(weekly.tasksCompleted)}
          delta={weekly.tasksDelta}
          prior={weekly.tasksCompletedPrior}
          color={theme.colors.info}
          higherIsBetter
          formatDelta={(d) => (d > 0 ? `+${d}` : `${d}`)}
        />
        <Divider spacing={16} />
        <BehaviourTrend
          label="Habit consistency"
          values={weekly.habitsTrend}
          summary={
            weekly.habitConsistency != null ? `${Math.round(weekly.habitConsistency * 100)}%` : '—'
          }
          delta={weekly.habitConsistencyDelta}
          prior={weekly.habitConsistencyPrior}
          color={theme.colors.accent}
          higherIsBetter
          formatDelta={(d) => `${d > 0 ? '+' : ''}${Math.round(d * 100)}%`}
          formatPrior={(v) => (v != null ? `${Math.round(v * 100)}%` : '—')}
        />
      </Card>

      {/* Section 4 — Alignment & values */}
      <SectionTitle index={4} title="Alignment & values" />
      <View style={styles.card}>
        <LifeAlignmentCard alignment={alignment} />
      </View>

      {/* Section 5 — Goals in motion */}
      <SectionTitle index={5} title="Goals in motion" />
      <Card padding={18} style={styles.card}>
        {activeGoals.length === 0 ? (
          <Text variant="body" color="textMuted">
            No active goals yet — set one to give the bigger picture a shape.
          </Text>
        ) : (
          activeGoals.map(({ goal, progress }, i) => (
            <View key={goal.id}>
              {i > 0 && <Divider spacing={14} />}
              <View style={styles.goalHead}>
                <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>
                  {goal.title}
                </Text>
                <Text variant="caption" color="textMuted">
                  {GOAL_HORIZON_LABEL[goal.horizon]}
                </Text>
              </View>
              <View style={styles.goalBar}>
                <View style={{ flex: 1 }}>
                  <ProgressBar progress={progress} />
                </View>
                <Text variant="caption" color="textSecondary" style={styles.goalPct}>
                  {Math.round(progress * 100)}%
                </Text>
              </View>
            </View>
          ))
        )}
      </Card>

      {/* Insight engine */}
      <SectionTitle index={6} title="Insights" />
      {insights.length === 0 ? (
        <Card tone="muted" padding={18}>
          <Text variant="body" color="textMuted">
            Keep reflecting — patterns between your mindset and your days appear here as the data
            grows.
          </Text>
        </Card>
      ) : (
        <View style={styles.insights}>
          {insights.map((ins) => (
            <Card key={ins.id} padding={16} style={styles.insightCard}>
              <View style={[styles.insightIcon, { backgroundColor: theme.colors.successSoft }]}>
                <Ionicons name="trending-up-outline" size={16} color={theme.colors.success} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{ins.text}</Text>
                <Text variant="caption" color="textMuted">
                  {ins.detail}
                </Text>
              </View>
            </Card>
          ))}
        </View>
      )}

      {/* Close the loop — mark the cadence done so it re-arms next cycle */}
      <View style={styles.actions}>
        <Button label="Mark week reviewed" icon="checkmark-done-outline" onPress={completeWeekly} />
        {cadence.quarterlyDue && (
          <Button
            label="Mark quarter reviewed"
            icon="compass-outline"
            variant="secondary"
            onPress={markQuarterlyReviewed}
          />
        )}
      </View>

      <Text variant="caption" color="textFaint" center style={styles.footer}>
        Mindset → Behaviour → Reflection → Improvement
      </Text>
    </Screen>
  );
}

// ── sub-components ────────────────────────────────────────────────────────────
function SectionTitle({ index, title }: { index: number; title: string }) {
  return (
    <View style={styles.sectionTitle}>
      <Text variant="label" color="textMuted">
        {String(index).padStart(2, '0')}
      </Text>
      <Text variant="heading">{title}</Text>
    </View>
  );
}

function TrendRow({
  label,
  values,
  avg,
  delta,
  color,
  higherIsBetter,
}: {
  label: string;
  values: (number | null)[];
  avg: number | null;
  delta: number | null;
  color: string;
  higherIsBetter: boolean;
}) {
  const theme = useTheme();
  const improving = delta != null && (higherIsBetter ? delta > 0 : delta < 0);
  const deltaColor =
    delta == null || Math.abs(delta) < 0.05
      ? theme.colors.textMuted
      : improving
        ? theme.colors.success
        : theme.colors.danger;
  return (
    <View>
      <View style={styles.trendHead}>
        <Text variant="subheading">{label}</Text>
        <View style={styles.trendStats}>
          <Text variant="bodyStrong">{avg != null ? avg.toFixed(1) : '—'}</Text>
          {delta != null && Math.abs(delta) >= 0.05 && (
            <View style={styles.deltaRow}>
              <Ionicons name={delta > 0 ? 'arrow-up' : 'arrow-down'} size={12} color={deltaColor} />
              <Text variant="caption" style={{ color: deltaColor }}>
                {Math.abs(delta).toFixed(1)}
              </Text>
            </View>
          )}
        </View>
      </View>
      <TrendChart values={values} color={color} labels={DAY_LABELS} height={56} />
    </View>
  );
}

function BehaviourTrend({
  label,
  values,
  summary,
  delta,
  prior,
  color,
  higherIsBetter,
  formatDelta,
  formatPrior,
}: {
  label: string;
  values: (number | null)[];
  summary: string;
  delta: number | null;
  prior: number | null;
  color: string;
  higherIsBetter: boolean;
  formatDelta: (d: number) => string;
  formatPrior?: (v: number | null) => string;
}) {
  const theme = useTheme();
  // Treat a delta close to zero as neutral so a 1-task swing doesn't get a red arrow.
  const meaningful = delta != null && Math.abs(delta) >= 0.01;
  const improving = meaningful && (higherIsBetter ? delta! > 0 : delta! < 0);
  const deltaColor = !meaningful
    ? theme.colors.textMuted
    : improving
      ? theme.colors.success
      : theme.colors.danger;
  const priorLabel = formatPrior ? formatPrior(prior) : prior != null ? String(prior) : '—';
  return (
    <View>
      <View style={styles.trendHead}>
        <Text variant="subheading">{label}</Text>
        <View style={styles.trendStats}>
          <Text variant="bodyStrong">{summary}</Text>
          {meaningful && (
            <View style={styles.deltaRow}>
              <Ionicons
                name={delta! > 0 ? 'arrow-up' : 'arrow-down'}
                size={12}
                color={deltaColor}
              />
              <Text variant="caption" style={{ color: deltaColor }}>
                {formatDelta(delta!)}
              </Text>
            </View>
          )}
        </View>
      </View>
      <TrendChart values={values} color={color} labels={DAY_LABELS} height={56} />
      <Text variant="caption" color="textFaint" style={styles.priorLabel}>
        Prior week: {priorLabel}
      </Text>
    </View>
  );
}

function MetricBar({
  label,
  ratio,
  caption,
  muted,
}: {
  label: string;
  ratio: number;
  caption: string;
  muted?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.metric}>
      <View style={styles.metricHead}>
        <Text variant="body">{label}</Text>
        <Text variant="caption" color={muted ? 'textFaint' : 'textSecondary'}>
          {caption}
        </Text>
      </View>
      <ProgressBar progress={ratio} color={muted ? theme.colors.border : theme.colors.accent} />
    </View>
  );
}

function StatChip({
  icon,
  value,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  label: string;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.statChip, { backgroundColor: theme.colors.backgroundDim }]}>
      <Ionicons name={icon} size={15} color={theme.colors.textSecondary} />
      <Text variant="bodyStrong">{value}</Text>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  headerTitles: { flex: 1, alignItems: 'center', gap: spacing['2xs'] },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing['2xl'],
    marginBottom: spacing['sm+'],
    marginLeft: spacing.xs,
  },
  card: { marginBottom: spacing.md },
  trendHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  trendStats: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  deltaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['2xs'] },
  metric: { marginBottom: spacing.lg, gap: spacing.sm },
  metricHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  subHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing['md+'],
  },
  streakRow: { flexDirection: 'row', gap: spacing['sm+'] },
  statChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['xs+'],
    paddingHorizontal: spacing.md,
    paddingVertical: spacing['sm+'],
    borderRadius: radius.md,
  },
  themes: { marginTop: spacing.lg },
  themesLabel: { marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  insightLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing['md+'],
  },
  mostUsed: { marginTop: spacing.lg },
  usedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  behaviourRow: { flexDirection: 'row' },
  behaviourStat: { flex: 1, alignItems: 'center', gap: spacing.xs },
  insights: { gap: spacing['sm+'] },
  insightCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  insightIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quarterChip: { marginTop: spacing.sm },
  goalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    marginBottom: spacing.sm,
  },
  goalBar: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  goalPct: { width: 38, textAlign: 'right' },
  actions: { gap: spacing['sm+'], marginTop: spacing['3xl'] },
  footer: { marginTop: spacing['2xl'] },
  priorLabel: { marginTop: spacing['xs+'] },
});
