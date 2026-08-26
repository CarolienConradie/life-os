import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { IconButton } from '@/components/IconButton';
import { ProgressRing } from '@/components/ProgressRing';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { CYCLE_CAVEAT, FLOW_OPTIONS, PHASE_BY_ID, SYMPTOM_LABEL } from '@/constants/cycle';
import { radius, spacing } from '@/constants/theme';
import { CycleCalendar, PeriodComposer } from '@/features';
import { useCycle } from '@/hooks/useCycle';
import { useTheme } from '@/hooks/useTheme';
import { selectSortedPeriods, useCycleStore } from '@/store/cycleStore';
import { useWellnessStore } from '@/store/wellnessStore';
import type { PeriodEntry } from '@/types';
import {
  cyclePhaseInsights,
  cycleRegularity,
  formatDate,
  relativeDay,
  todayISO,
  topSymptoms,
} from '@/utils';

const flowLabel = (id?: string) => FLOW_OPTIONS.find((f) => f.id === id)?.label;

export function CycleScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const status = useCycle();
  const periods = useCycleStore(selectSortedPeriods);
  const checkIns = useWellnessStore((s) => s.checkIns);
  const updatePeriod = useCycleStore((s) => s.update);
  const removePeriod = useCycleStore((s) => s.remove);

  const patterns = cyclePhaseInsights(periods, checkIns);
  const regularity = cycleRegularity(periods);
  const commonSymptoms = topSymptoms(periods);

  const wellbeingTrends = React.useMemo(() => {
    const recent = periods.slice(0, 6);
    const avg = (pick: (p: PeriodEntry) => number | undefined): number | null => {
      const values = recent.map(pick).filter((v): v is number => typeof v === 'number');
      if (values.length === 0) return null;
      return values.reduce((a, b) => a + b, 0) / values.length;
    };
    return {
      cramps: avg((p) => p.crampIntensity),
      sleep: avg((p) => p.sleepQuality),
      energy: avg((p) => p.energy),
      mood: avg((p) => p.mood),
      count: recent.length,
    };
  }, [periods]);

  const hasWellbeingData =
    wellbeingTrends.cramps !== null ||
    wellbeingTrends.sleep !== null ||
    wellbeingTrends.energy !== null ||
    wellbeingTrends.mood !== null;

  const [composer, setComposer] = useState<{ open: boolean; entry: PeriodEntry | null }>({
    open: false,
    entry: null,
  });

  const meta = status.phase ? PHASE_BY_ID[status.phase] : null;
  const ringProgress = status.cycleDay ? Math.min(1, status.cycleDay / status.avgCycleLength) : 0;

  function markEndedToday() {
    const last = periods[0];
    if (last) updatePeriod(last.id, { endDate: todayISO() });
  }

  function confirmDelete(entry: PeriodEntry) {
    Alert.alert('Delete period', 'Remove this logged period?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => removePeriod(entry.id) },
    ]);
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
          <Text variant="title">Cycle</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {/* Current status */}
      <Card padding={20} style={styles.statusCard}>
        {status.hasData && meta ? (
          <>
            <View style={styles.statusTop}>
              <ProgressRing
                progress={ringProgress}
                size={92}
                strokeWidth={8}
                color={meta.color}
                label={`${status.cycleDay}`}
                caption="day"
              />
              <View style={styles.statusText}>
                <Text variant="label" color="textMuted">
                  {status.daysUntilNext != null && status.daysUntilNext < 0
                    ? `${Math.abs(status.daysUntilNext)} day${status.daysUntilNext === -1 ? '' : 's'} late`
                    : status.isOnPeriod
                      ? 'On your period'
                      : 'Current phase'}
                </Text>
                <Text variant="heading">{meta.label}</Text>
                <Text variant="caption" color="textMuted">
                  {meta.note}
                </Text>
              </View>
            </View>
            {status.graceLevel !== 'none' && (
              <View style={[styles.graceLine, { backgroundColor: theme.colors.accentSoft }]}>
                <Ionicons name="heart-outline" size={14} color={theme.colors.accentDeep} />
                <Text variant="caption" color="accentDeep" style={{ flex: 1 }}>
                  {status.graceLevel === 'extra'
                    ? 'Extra grace today — rest counts as progress.'
                    : 'A gentler few days — lower the bar where you can.'}
                </Text>
              </View>
            )}
          </>
        ) : (
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.colors.accentSoft }]}>
              <Ionicons name="ellipse-outline" size={22} color={theme.colors.accentDeep} />
            </View>
            <Text variant="subheading" center>
              Track your cycle
            </Text>
            <Text variant="caption" color="textMuted" center style={{ maxWidth: 280 }}>
              Log your period and the app will learn your rhythm — showing your phase, predicting
              ahead, and easing up when you need grace.
            </Text>
          </View>
        )}
      </Card>

      {/* Log actions */}
      <View style={styles.actions}>
        <Button
          label="Log a period"
          icon="add"
          onPress={() => setComposer({ open: true, entry: null })}
        />
        {status.isOngoing && (
          <Button
            label="Mark period ended today"
            variant="secondary"
            size="md"
            icon="checkmark"
            onPress={markEndedToday}
          />
        )}
      </View>

      {status.hasData && (
        <>
          {/* Calendar */}
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            Calendar
          </Text>
          <View style={styles.block}>
            <CycleCalendar
              onPressDay={(date, entry) => {
                if (entry) {
                  setComposer({ open: true, entry });
                } else if (date <= todayISO()) {
                  // Allow logging a past day quickly
                  setComposer({ open: true, entry: null });
                }
              }}
            />
          </View>

          {/* Predictions */}
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            What's ahead
          </Text>
          <Card padding={18} style={styles.block}>
            <PredRow
              icon="calendar-outline"
              label="Next period"
              value={
                status.nextStart
                  ? `${formatDate(status.nextStart)} · ${relativeDay(status.nextStart)}`
                  : '—'
              }
            />
            <Divider spacing={12} />
            <PredRow
              icon="ellipse-outline"
              label="Ovulation (est.)"
              value={status.ovulation ? formatDate(status.ovulation) : '—'}
            />
            <Divider spacing={12} />
            <PredRow
              icon="flower-outline"
              label="Fertile window (est.)"
              value={
                status.fertileWindow
                  ? `${formatDate(status.fertileWindow.start)} – ${formatDate(status.fertileWindow.end)}`
                  : '—'
              }
            />
            <View style={styles.caveat}>
              <Ionicons
                name="information-circle-outline"
                size={13}
                color={theme.colors.textFaint}
              />
              <Text variant="caption" color="textFaint" style={{ flex: 1 }}>
                {CYCLE_CAVEAT}
                {!status.confident ? ' Predictions sharpen as you log more cycles.' : ''}
              </Text>
            </View>
          </Card>

          {/* Averages */}
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            Your averages
          </Text>
          <Card padding={18} style={styles.block}>
            <View style={styles.avgRow}>
              <Avg value={`${status.avgCycleLength}`} unit="days" label="Cycle" />
              <Avg value={`${status.avgPeriodLength}`} unit="days" label="Period" />
              <Avg
                value={`${status.cyclesLogged}`}
                unit={status.cyclesLogged === 1 ? 'cycle' : 'cycles'}
                label="Logged"
              />
            </View>
            {regularity.label && (
              <View style={[styles.regularity, { borderTopColor: theme.colors.borderSoft }]}>
                <Ionicons name="pulse-outline" size={14} color={theme.colors.textMuted} />
                <Text variant="caption" color="textMuted">
                  {regularity.label === 'regular'
                    ? `Fairly regular · ±${regularity.variability} days`
                    : regularity.label === 'somewhat'
                      ? `Somewhat variable · ±${regularity.variability} days`
                      : `Quite variable · ±${regularity.variability} days`}
                </Text>
              </View>
            )}
          </Card>

          {/* Common symptoms */}
          {commonSymptoms.length > 0 && (
            <>
              <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                Common symptoms
              </Text>
              <Card padding={14} style={styles.block}>
                <View style={styles.symChips}>
                  {commonSymptoms.map((s) => (
                    <View
                      key={s.id}
                      style={[styles.symChip, { backgroundColor: theme.colors.backgroundDim }]}
                    >
                      <Text variant="caption" color="textSecondary">
                        {SYMPTOM_LABEL[s.id] ?? s.id}
                      </Text>
                      <Text variant="caption" color="textFaint">
                        ×{s.count}
                      </Text>
                    </View>
                  ))}
                </View>
              </Card>
            </>
          )}

          {/* Wellbeing trends */}
          {hasWellbeingData && (
            <>
              <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                Wellbeing trends
              </Text>
              <Card padding={16} style={styles.block}>
                <Text variant="caption" color="textFaint" style={{ marginBottom: spacing['sm+'] }}>
                  Averages across your last {wellbeingTrends.count}{' '}
                  {wellbeingTrends.count === 1 ? 'period' : 'periods'}
                </Text>
                <View style={styles.trendGrid}>
                  {wellbeingTrends.cramps !== null && (
                    <TrendCell label="Cramps" value={wellbeingTrends.cramps} scale="1–5" />
                  )}
                  {wellbeingTrends.sleep !== null && (
                    <TrendCell label="Sleep" value={wellbeingTrends.sleep} scale="1–10" />
                  )}
                  {wellbeingTrends.energy !== null && (
                    <TrendCell label="Energy" value={wellbeingTrends.energy} scale="1–10" />
                  )}
                  {wellbeingTrends.mood !== null && (
                    <TrendCell label="Mood" value={wellbeingTrends.mood} scale="1–10" />
                  )}
                </View>
              </Card>
            </>
          )}

          {/* Patterns — cycle × how you feel */}
          {checkIns.length > 0 && (
            <>
              <Text variant="label" color="textMuted" style={styles.sectionLabel}>
                Patterns
              </Text>
              {patterns.length === 0 ? (
                <Card tone="muted" padding={16} style={styles.block}>
                  <Text variant="caption" color="textMuted">
                    Keep logging your cycle and daily check-ins — patterns between your phase and
                    how you feel will appear here.
                  </Text>
                </Card>
              ) : (
                <View style={styles.patterns}>
                  {patterns.map((p) => (
                    <Card key={p.id} padding={14} style={styles.patternCard}>
                      <View
                        style={[styles.patternIcon, { backgroundColor: theme.colors.accentSoft }]}
                      >
                        <Ionicons name="pulse-outline" size={15} color={theme.colors.accentDeep} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyStrong">{p.text}</Text>
                        <Text variant="caption" color="textMuted">
                          {p.detail}
                        </Text>
                      </View>
                    </Card>
                  ))}
                </View>
              )}
            </>
          )}

          {/* History */}
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            History
          </Text>
          <Card padding={8} style={styles.block}>
            {periods.map((p, i) => (
              <View key={p.id}>
                {i > 0 && <Divider />}
                <Pressable
                  style={styles.histRow}
                  onPress={() => setComposer({ open: true, entry: p })}
                >
                  <View style={[styles.histDot, { backgroundColor: theme.colors.accent }]} />
                  <View style={{ flex: 1 }}>
                    <Text variant="body">
                      {formatDate(p.startDate)}
                      {p.endDate ? ` – ${formatDate(p.endDate)}` : ' – ongoing'}
                    </Text>
                    {flowLabel(p.flow) && (
                      <Text variant="caption" color="textMuted">
                        {flowLabel(p.flow)} flow
                      </Text>
                    )}
                    {p.symptoms.length > 0 && (
                      <Text variant="caption" color="textFaint" numberOfLines={1}>
                        {p.symptoms.map((s) => SYMPTOM_LABEL[s] ?? s).join(' · ')}
                      </Text>
                    )}
                  </View>
                  <IconButton
                    icon="trash-outline"
                    size={16}
                    color={theme.colors.textFaint}
                    onPress={() => confirmDelete(p)}
                    accessibilityLabel="Delete this period"
                  />
                </Pressable>
              </View>
            ))}
          </Card>
        </>
      )}

      <PeriodComposer
        visible={composer.open}
        entry={composer.entry}
        onClose={() => setComposer({ open: false, entry: null })}
      />
    </Screen>
  );
}

function PredRow({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.predRow}>
      <Ionicons name={icon} size={16} color={theme.colors.textMuted} />
      <Text variant="body" color="textSecondary" style={{ flex: 1 }}>
        {label}
      </Text>
      <Text variant="bodyStrong">{value}</Text>
    </View>
  );
}

function Avg({ value, unit, label }: { value: string; unit: string; label: string }) {
  return (
    <View style={styles.avg}>
      <Text variant="display" style={{ fontSize: 26 }}>
        {value}
      </Text>
      <Text variant="caption" color="textMuted">
        {unit}
      </Text>
      <Text variant="caption" color="textFaint">
        {label}
      </Text>
    </View>
  );
}

function TrendCell({ label, value, scale }: { label: string; value: number; scale: string }) {
  return (
    <View style={styles.trendCell}>
      <Text variant="caption" color="textMuted">
        {label}
      </Text>
      <Text variant="heading" style={{ marginTop: spacing['2xs'] }}>
        {value.toFixed(1)}
      </Text>
      <Text variant="caption" color="textFaint">
        {scale}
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
  headerTitles: { flex: 1, alignItems: 'center' },
  statusCard: { marginBottom: spacing['md+'] },
  statusTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  statusText: { flex: 1, gap: spacing.xs },
  graceLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing.lg,
  },
  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  actions: { gap: spacing['sm+'] },
  sectionLabel: { marginTop: spacing['2xl'], marginBottom: spacing['sm+'], marginLeft: spacing.xs },
  block: { marginBottom: spacing.xs },
  predRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  caveat: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing['xs+'],
    marginTop: spacing.lg,
  },
  avgRow: { flexDirection: 'row' },
  avg: { flex: 1, alignItems: 'center', gap: spacing['2xs'] },
  patterns: { gap: spacing['sm+'] },
  patternCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  patternIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  regularity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    paddingTop: spacing['md+'],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  symChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  trendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  trendCell: {
    width: '50%',
    paddingVertical: spacing.sm,
    gap: spacing['2xs'],
  },
  symChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing['xs+'],
    borderRadius: radius.sm,
  },
  histRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.sm,
  },
  histDot: { width: 8, height: 8, borderRadius: radius.full },
});
