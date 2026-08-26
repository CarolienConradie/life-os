import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Heatmap } from '@/components/Heatmap';
import { LineChart } from '@/components/LineChart';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { TrendChart } from '@/components/TrendChart';
import { radius, spacing } from '@/constants/theme';
import { LifeAlignmentCard } from '@/features';
import { useInsights } from '@/hooks/useInsights';
import { useMoodAnalytics } from '@/hooks/useMoodAnalytics';
import { useTheme } from '@/hooks/useTheme';
import type { RetiredScreenParamList } from '@/navigation/types';
import { useAuthStore } from '@/store/authStore';
import { routineProgress, selectActiveRoutines, useRoutinesStore } from '@/store/routinesStore';

type Nav = NativeStackNavigationProp<RetiredScreenParamList>;

function avgOf(values: (number | null)[]): number | null {
  const nums = values.filter((v): v is number => v != null);
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
}
const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);
const ten = (v: number | null) => (v == null ? '—' : v.toFixed(1));
const dayLabels = (labels: string[]) => labels.map((l) => l.charAt(0));

export function AnalyticsScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const profile = useAuthStore((s) => s.profile);
  const {
    alignment,
    trends,
    moodProductivity,
    gratitude,
    affirmations,
    weekly,
    insights,
    gratitudeCounts,
    daysTracked,
  } = useInsights();

  const routines = useRoutinesStore(selectActiveRoutines);
  const routineAdherence = routines.length
    ? routines.reduce((sum, r) => sum + routineProgress(r), 0) / routines.length
    : null;

  const moodAnalytics = useMoodAnalytics();
  const taskComp = alignment.components.find((c) => c.key === 'tasks');
  const labels = dayLabels(trends.labels);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="title">Life analytics</Text>
          <Text variant="body" color="textMuted">
            Behaviour, emotion & mindset — together
          </Text>
        </View>
        <Avatar name={profile?.displayName ?? 'You'} size={40} />
      </View>

      {/* Life Alignment Score */}
      <View style={styles.block}>
        <LifeAlignmentCard alignment={alignment} />
      </View>

      {/* Alignment map — the values↔goals↔habits↔tasks links graph */}
      <Card onPress={() => navigation.navigate('AlignmentMap')} padding={16} style={styles.block}>
        <View style={styles.mapRow}>
          <View style={[styles.mapIcon, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="git-network-outline" size={18} color={theme.colors.accentDeep} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Alignment map</Text>
            <Text variant="caption" color="textMuted">
              See how your values, goals & habits connect
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </View>
      </Card>

      {daysTracked < 3 && (
        <View style={styles.block}>
          <WarmingUp
            title="Your analytics are warming up"
            message="Charts and patterns grow richer each day you log — even a quick check-in counts."
            daysTracked={daysTracked}
          />
        </View>
      )}

      {/* Tracked data streams */}
      <SectionLabel text="Tracked data streams" />
      <View style={styles.streams}>
        <StreamCard
          icon="pulse-outline"
          tone={theme.colors.info}
          title="Behaviour"
          metrics={[
            { label: 'Task completion', value: taskComp?.available ? pct(taskComp.value) : '—' },
            { label: 'Habit consistency', value: pct(weekly.habitConsistency) },
            { label: 'Routine adherence', value: pct(routineAdherence) },
          ]}
        />
        <StreamCard
          icon="heart-outline"
          tone={theme.colors.danger}
          title="Emotional"
          metrics={[
            { label: 'Mood', value: `${ten(avgOf(trends.mood))} / 10` },
            { label: 'Energy', value: `${ten(avgOf(trends.energy))} / 10` },
            { label: 'Stress', value: `${ten(avgOf(trends.stress))} / 10` },
          ]}
        />
        <StreamCard
          icon="sparkles-outline"
          tone={theme.colors.accentDeep}
          title="Mindset"
          metrics={[
            { label: 'Gratitude streak', value: `${gratitude.streak}d` },
            { label: 'Affirmation streak', value: `${affirmations.streak}d` },
            { label: 'Intention alignment', value: pct(weekly.intentionAlignment) },
          ]}
        />
      </View>

      {/* Mood insights — emotion frequency, best/worst days, stability */}
      {moodAnalytics.totalCheckIns > 0 && (
        <>
          <SectionLabel text="Mood insights" />
          <Card padding={16} style={styles.block}>
            <View style={styles.moodInsightHead}>
              <Text variant="bodyStrong">Emotional snapshot</Text>
              <Text variant="caption" color="textMuted">
                {moodAnalytics.totalCheckIns} check-ins
              </Text>
            </View>
            <View style={styles.moodInsightGrid}>
              {moodAnalytics.moodFrequencies.slice(0, 5).map((f) => (
                <View key={f.label} style={styles.moodFreqRow}>
                  <Text variant="bodyStrong" style={{ fontSize: 13, flex: 1 }}>
                    {f.label}
                  </Text>
                  <View
                    style={[styles.moodFreqBar, { backgroundColor: theme.colors.backgroundDim }]}
                  >
                    <View
                      style={[
                        styles.moodFreqFill,
                        {
                          width: `${Math.round(f.share * 100)}%`,
                          backgroundColor: theme.colors.accent,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    variant="caption"
                    color="textMuted"
                    style={{ minWidth: 28, textAlign: 'right' }}
                  >
                    {f.count}
                  </Text>
                </View>
              ))}
            </View>
            <View style={styles.moodMetaRow}>
              <View style={styles.moodMeta}>
                <Text variant="caption" color="textMuted">
                  Stability
                </Text>
                <Text variant="bodyStrong">
                  {moodAnalytics.stability >= 0.7
                    ? 'Stable'
                    : moodAnalytics.stability >= 0.4
                      ? 'Variable'
                      : 'Volatile'}
                </Text>
              </View>
              {moodAnalytics.weeklyAvg && (
                <View style={styles.moodMeta}>
                  <Text variant="caption" color="textMuted">
                    Weekly avg
                  </Text>
                  <Text variant="bodyStrong">{moodAnalytics.weeklyAvg.toFixed(1)}</Text>
                </View>
              )}
              {moodAnalytics.monthlyAvg && (
                <View style={styles.moodMeta}>
                  <Text variant="caption" color="textMuted">
                    Monthly avg
                  </Text>
                  <Text variant="bodyStrong">{moodAnalytics.monthlyAvg.toFixed(1)}</Text>
                </View>
              )}
            </View>
          </Card>

          {moodAnalytics.causeFrequencies.length > 0 && (
            <Card padding={16} style={styles.block}>
              <Text variant="bodyStrong" style={{ marginBottom: spacing['sm+'] }}>
                Common triggers
              </Text>
              <View style={styles.causeList}>
                {moodAnalytics.causeFrequencies.map((c) => (
                  <View key={c.cause} style={styles.causeRow}>
                    <Text variant="body" color="textSecondary" style={{ flex: 1 }}>
                      {c.cause}
                    </Text>
                    <Text variant="caption" color="textMuted">
                      {c.count}x
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          )}

          {moodAnalytics.bestDays.length > 0 && (
            <Card padding={16} style={styles.block}>
              <View style={styles.bestWorstRow}>
                <View style={{ flex: 1 }}>
                  <Text
                    variant="caption"
                    color="textMuted"
                    style={{ fontWeight: '600', marginBottom: spacing['xs+'] }}
                  >
                    Best days
                  </Text>
                  {moodAnalytics.bestDays.map((d) => (
                    <Text key={d.date} variant="caption" color="textSecondary">
                      {d.date.slice(5)} · {d.avgMood.toFixed(1)}
                    </Text>
                  ))}
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    variant="caption"
                    color="textMuted"
                    style={{ fontWeight: '600', marginBottom: spacing['xs+'] }}
                  >
                    Toughest days
                  </Text>
                  {moodAnalytics.worstDays.map((d) => (
                    <Text key={d.date} variant="caption" color="textSecondary">
                      {d.date.slice(5)} · {d.avgMood.toFixed(1)}
                    </Text>
                  ))}
                </View>
              </View>
            </Card>
          )}
        </>
      )}

      {/* Core trends */}
      <SectionLabel text="Trends · last 14 days" />
      <Card padding={18} style={styles.block}>
        <ChartTitle label="Mood over time" value={`avg ${ten(avgOf(trends.mood))}`} />
        <LineChart
          series={[{ values: trends.mood, color: theme.colors.accent }]}
          min={1}
          max={10}
          height={110}
          labels={labels}
        />
      </Card>

      <Card padding={18} style={styles.block}>
        <ChartTitle label="Productivity & habit adherence" />
        <LineChart
          series={[
            { values: trends.productivity, color: theme.colors.info },
            { values: trends.habitAdherence, color: theme.colors.accent },
          ]}
          min={0}
          max={1}
          height={110}
          labels={labels}
        />
        <Legend
          items={[
            { color: theme.colors.info, label: 'Productivity' },
            { color: theme.colors.accent, label: 'Habits' },
          ]}
        />
      </Card>

      <Card padding={18} style={styles.block}>
        <ChartTitle
          label="Mindset consistency"
          value={`${Math.round((avgOf(trends.mindset) ?? 0) * 100)}%`}
        />
        <TrendChart
          values={trends.mindset}
          max={1}
          color={theme.colors.accentDeep}
          height={56}
          labels={labels}
        />
      </Card>

      {/* Mood vs productivity */}
      <SectionLabel text="Mood vs productivity" />
      <Card padding={18} style={styles.block}>
        <ChartTitle label={moodProductivity.label} />
        <LineChart
          series={[
            { values: moodProductivity.moodNorm, color: theme.colors.accent },
            { values: moodProductivity.productivityNorm, color: theme.colors.info },
          ]}
          min={0}
          max={1}
          height={120}
        />
        <Legend
          items={[
            { color: theme.colors.accent, label: 'Mood' },
            { color: theme.colors.info, label: 'Productivity' },
          ]}
        />
      </Card>

      {/* Gratitude streak heatmap */}
      <SectionLabel text="Gratitude streak" />
      <Card padding={18} style={styles.block}>
        <ChartTitle
          label={`${gratitude.streak}-day streak`}
          value={`${gratitude.totalItems} noted`}
        />
        <Heatmap
          color={theme.colors.accent}
          getIntensity={(date) => {
            const c = gratitudeCounts.get(date) ?? 0;
            return c > 0 ? Math.min(1, c / 3) : 0;
          }}
        />
      </Card>

      {/* Affirmation usage trends */}
      <SectionLabel text="Affirmation usage" />
      <Card padding={18} style={styles.block}>
        <TrendChart
          values={trends.affirmationCounts}
          max={Math.max(3, ...trends.affirmationCounts)}
          color={theme.colors.accentDeep}
          height={50}
          labels={labels}
        />
        {affirmations.themeInsight && (
          <View style={[styles.insightLine, { backgroundColor: theme.colors.accentSoft }]}>
            <Ionicons name="bulb-outline" size={15} color={theme.colors.accentDeep} />
            <Text variant="caption" color="accentDeep" style={{ flex: 1 }}>
              {affirmations.themeInsight}
            </Text>
          </View>
        )}
        {affirmations.categories.length > 0 && (
          <View style={styles.chips}>
            {affirmations.categories.slice(0, 4).map((c) => (
              <Chip key={c.id} label={`${c.label} · ${c.count}`} />
            ))}
          </View>
        )}
      </Card>

      {/* Cross-system insights */}
      <SectionLabel text="Insights" />
      {insights.length === 0 ? (
        <WarmingUp
          title="Insights are warming up"
          message={
            daysTracked < 7
              ? 'Cross-system patterns usually emerge after about a week of logging.'
              : 'Keep going — clearer patterns are forming as you log.'
          }
          daysTracked={daysTracked}
        />
      ) : (
        <View style={styles.insights}>
          {insights.map((ins) => (
            <Card key={ins.id} padding={16} style={styles.insightCard}>
              <View style={[styles.insightIcon, { backgroundColor: theme.colors.successSoft }]}>
                <Ionicons name="git-compare-outline" size={16} color={theme.colors.success} />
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

      <Text variant="caption" color="textFaint" center style={styles.footer}>
        Mindset → Behaviour → Reflection → Improvement
      </Text>
    </Screen>
  );
}

// ── sub-components ────────────────────────────────────────────────────────────
function SectionLabel({ text }: { text: string }) {
  return (
    <Text variant="label" color="textMuted" style={styles.sectionLabel}>
      {text}
    </Text>
  );
}

function StreamCard({
  icon,
  tone,
  title,
  metrics,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  tone: string;
  title: string;
  metrics: { label: string; value: string }[];
}) {
  return (
    <Card padding={16} style={styles.streamCard}>
      <View style={styles.streamHead}>
        <View style={[styles.streamIcon, { backgroundColor: tone + '1A' }]}>
          <Ionicons name={icon} size={16} color={tone} />
        </View>
        <Text variant="subheading">{title}</Text>
      </View>
      <View style={styles.metrics}>
        {metrics.map((m) => (
          <View key={m.label} style={styles.metricRow}>
            <Text variant="caption" color="textMuted">
              {m.label}
            </Text>
            <Text variant="bodyStrong">{m.value}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

function ChartTitle({ label, value }: { label: string; value?: string }) {
  return (
    <View style={styles.chartTitle}>
      <Text variant="subheading" style={{ flex: 1 }} numberOfLines={1}>
        {label}
      </Text>
      {value && (
        <Text variant="caption" color="textMuted">
          {value}
        </Text>
      )}
    </View>
  );
}

function WarmingUp({
  title,
  message,
  daysTracked,
}: {
  title: string;
  message: string;
  daysTracked: number;
}) {
  const theme = useTheme();
  return (
    <Card tone="muted" padding={18}>
      <View style={styles.warmHead}>
        <View style={[styles.warmIcon, { backgroundColor: theme.colors.accentSoft }]}>
          <Ionicons name="hourglass-outline" size={16} color={theme.colors.accentDeep} />
        </View>
        <Text variant="subheading" style={{ flex: 1 }}>
          {title}
        </Text>
      </View>
      <Text variant="body" color="textMuted" style={styles.warmMsg}>
        {message}
      </Text>
      <ProgressBar progress={Math.min(1, daysTracked / 7)} />
      <Text variant="caption" color="textFaint" style={styles.warmCount}>
        {daysTracked} {daysTracked === 1 ? 'day' : 'days'} tracked
      </Text>
    </Card>
  );
}

function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <View style={styles.legend}>
      {items.map((it) => (
        <View key={it.label} style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: it.color }]} />
          <Text variant="caption" color="textMuted">
            {it.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    marginBottom: spacing.xl,
  },
  block: { marginBottom: spacing.md },
  moodInsightHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing['md+'],
  },
  moodInsightGrid: { gap: spacing.sm, marginBottom: spacing['md+'] },
  moodFreqRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  moodFreqBar: { flex: 1, height: 6, borderRadius: radius.full, overflow: 'hidden' },
  moodFreqFill: { height: '100%', borderRadius: 3 },
  moodMetaRow: { flexDirection: 'row', gap: spacing.xl },
  moodMeta: { gap: spacing['2xs'] },
  causeList: { gap: spacing.sm },
  causeRow: { flexDirection: 'row', alignItems: 'center' },
  bestWorstRow: { flexDirection: 'row', gap: spacing.lg },
  mapRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  mapIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionLabel: { marginTop: spacing.xl, marginBottom: spacing['sm+'], marginLeft: spacing.xs },
  streams: { gap: spacing['sm+'] },
  streamCard: { gap: spacing.md },
  streamHead: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  streamIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metrics: { gap: spacing.sm },
  metricRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chartTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing['md+'],
  },
  legend: {
    flexDirection: 'row',
    gap: spacing.lg,
    marginTop: spacing.md,
    justifyContent: 'center',
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'] },
  legendDot: { width: 10, height: 10, borderRadius: radius.full },
  insightLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing['md+'],
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing['md+'] },
  insights: { gap: spacing['sm+'] },
  insightCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  insightIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warmHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    marginBottom: spacing['sm+'],
  },
  warmIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warmMsg: { marginBottom: spacing['md+'] },
  warmCount: { marginTop: spacing.sm },
  footer: { marginTop: spacing['3xl'] },
});
