import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Divider } from '@/components/Divider';
import { ProgressBar } from '@/components/ProgressBar';
import { TrendChart } from '@/components/TrendChart';
import { IconButton } from '@/components/IconButton';
import { useTheme } from '@/hooks/useTheme';
import { useInsights } from '@/hooks/useInsights';
import { addDays, formatDate, shortWeekday, todayISO } from '@/utils';

const DAY_LABELS = Array.from({ length: 7 }, (_, i) => shortWeekday(addDays(todayISO(), -6 + i)).charAt(0));

export function WeeklyReviewScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const { gratitude, affirmations, weekly, insights } = useInsights();

  const rangeLabel = `${formatDate(addDays(todayISO(), -6))} – ${formatDate(todayISO())}`;

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={() => navigation.goBack()} />
        <View style={styles.headerTitles}>
          <Text variant="title">Weekly review</Text>
          <Text variant="caption" color="textMuted">
            {rangeLabel}
          </Text>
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
        <MetricBar label="Gratitude" ratio={weekly.gratitudeConsistency} caption={`${Math.round(weekly.gratitudeConsistency * 7)}/7 days`} />
        <MetricBar label="Affirmations" ratio={weekly.affirmationConsistency} caption={`${Math.round(weekly.affirmationConsistency * 7)}/7 days`} />
        <MetricBar
          label="Intention alignment"
          ratio={weekly.intentionAlignment ?? 0}
          caption={weekly.intentionAlignment != null ? `${Math.round(weekly.intentionAlignment * 100)}%` : 'No data'}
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
          <StatChip icon="flame-outline" value={`${gratitude.streak}`} label={`day${gratitude.streak === 1 ? '' : 's'} streak`} />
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
        <View style={styles.behaviourRow}>
          <View style={styles.behaviourStat}>
            <Text variant="display" style={{ fontSize: 30 }}>
              {weekly.tasksCompleted}
            </Text>
            <Text variant="caption" color="textMuted">
              tasks completed
            </Text>
          </View>
          <View style={[styles.behaviourStat, { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: theme.colors.border }]}>
            <Text variant="display" style={{ fontSize: 30 }}>
              {weekly.habitConsistency != null ? `${Math.round(weekly.habitConsistency * 100)}%` : '—'}
            </Text>
            <Text variant="caption" color="textMuted">
              habit consistency
            </Text>
          </View>
        </View>
      </Card>

      {/* Insight engine */}
      <SectionTitle index={4} title="Insights" />
      {insights.length === 0 ? (
        <Card tone="muted" padding={18}>
          <Text variant="body" color="textMuted">
            Keep journaling — patterns between your mindset and your days appear here as the data grows.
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
              <Ionicons
                name={delta > 0 ? 'arrow-up' : 'arrow-down'}
                size={12}
                color={deltaColor}
              />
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

function StatChip({ icon, value, label }: { icon: keyof typeof Ionicons.glyphMap; value: string; label: string }) {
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
  header: { flexDirection: 'row', alignItems: 'center', paddingTop: 8, marginBottom: 8 },
  headerTitles: { flex: 1, alignItems: 'center', gap: 2 },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 24, marginBottom: 10, marginLeft: 4 },
  card: { marginBottom: 12 },
  trendHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  trendStats: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  deltaRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  metric: { marginBottom: 16, gap: 8 },
  metricHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  subHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  streakRow: { flexDirection: 'row', gap: 10 },
  statChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  themes: { marginTop: 16 },
  themesLabel: { marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  insightLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    marginTop: 14,
  },
  mostUsed: { marginTop: 16 },
  usedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  behaviourRow: { flexDirection: 'row' },
  behaviourStat: { flex: 1, alignItems: 'center', gap: 4 },
  insights: { gap: 10 },
  insightCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  insightIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  footer: { marginTop: 28 },
});
