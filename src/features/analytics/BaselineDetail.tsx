import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Pressable } from '@/components/Pressable';
import { SectionHeader } from '@/components/SectionHeader';
import { Text } from '@/components/Text';
import { EVENING_STATE_VARIABLES, MORNING_STATE_VARIABLES } from '@/constants/dailyState';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { StateMeasure } from '@/types';
import type { DailyObservation } from '@/utils';
import { effectiveNOfSeries, EVIDENCE_GATES, mean, questionChangeNote } from '@/utils';

import { CoveragePanel } from '../research/CoveragePanel';
import { VariablePanel } from '../research/VariablePanel';
import { ForestPlot, type ForestRow } from './viz/ForestPlot';

interface BaselineDetailProps {
  rows: DailyObservation[];
}

const asPercent = (n: number) => `${Math.round(n * 100)}%`;

/**
 * The audit, in full: coverage, then every measured variable's descriptives.
 *
 * This was its own screen ("Baseline"), sitting beside Analytics in the nav and
 * asking the reader to choose between two pages before knowing which question
 * they had. The *jobs* are still distinct: Analytics states findings, this
 * audits whether the dataset behind them is trustworthy, but that is a reading
 * order, not two destinations, so it now lives at the bottom of Analytics as
 * the section you drop into when a number surprises you.
 *
 * What it must never become is a place findings appear. It is deliberately
 * dumb: distributions and counts, no claims, no comparisons, no score.
 */
export function BaselineDetail({ rows }: BaselineDetailProps) {
  const col = <K extends keyof DailyObservation>(key: K) =>
    rows.map((r) => r[key] as number | null);

  const boolCol = (key: keyof DailyObservation) =>
    rows.map((r) => (r[key] ? 1 : 0) as number | null);

  const theme = useTheme();
  const [showDays, setShowDays] = useState(false);
  const dates = rows.map((r) => r.date);
  const measureRow = (
    label: string,
    values: (number | null)[],
    kind: 'score' | 'rate',
    note?: string | null,
  ) => overviewRow(label, values, dates, kind, note);
  // A question reworded inside the window says so on its row: the average
  // joins two versions of it.
  const from = dates[0];
  const to = dates[dates.length - 1];
  const changed = (slot: 'morning' | 'evening', measure: StateMeasure) =>
    from && to ? questionChangeNote(slot, measure, from, to) : null;

  return (
    <View>
      <View style={styles.coverage}>
        <CoveragePanel rows={rows} />
      </View>

      {/* Every measure at a glance, each on the axis it shares with its
          neighbours: the average as a dot, the range it plausibly sits in as a
          bar, corrected for day-to-day carry-over, since these are daily
          series. Tap a row for its count and its most common answer. */}
      <SectionHeader
        title="Every measure, averaged"
        caption="Dot: the average · bar: where it plausibly sits"
      />
      <View style={styles.stack}>
        <Card padding={spacing.lg}>
          <Text variant="caption" color="textMuted" style={styles.plotTitle}>
            Morning check-in · 1–10
          </Text>
          <ForestPlot
            rows={MORNING_STATE_VARIABLES.map((v) =>
              measureRow(
                v.label,
                col(`morning_${toColumn(v.id)}` as keyof DailyObservation),
                'score',
                changed('morning', v.id),
              ),
            )}
            {...SCORE}
          />
        </Card>
        <Card padding={spacing.lg}>
          <Text variant="caption" color="textMuted" style={styles.plotTitle}>
            Evening check-in · 1–10
          </Text>
          <ForestPlot
            rows={EVENING_STATE_VARIABLES.map((v) =>
              measureRow(
                v.label,
                col(`evening_${toColumn(v.id)}` as keyof DailyObservation),
                'score',
                changed('evening', v.id),
              ),
            )}
            {...SCORE}
          />
        </Card>
        <Card padding={spacing.lg}>
          <Text variant="caption" color="textMuted" style={styles.plotTitle}>
            What was done · share of days
          </Text>
          <ForestPlot
            rows={[
              measureRow('Habits', col('habit_completion_rate'), 'rate'),
              measureRow('Routines', col('routine_completion_rate'), 'rate'),
              measureRow('Tasks', col('task_completion_rate'), 'rate'),
              measureRow('Gratitude', boolCol('gratitude_completed'), 'rate'),
              measureRow('Intention', boolCol('intention_present'), 'rate'),
              measureRow('Exercise', boolCol('exercise_completed'), 'rate'),
              measureRow('Meditation', boolCol('meditation_completed'), 'rate'),
            ]}
            {...RATE}
          />
        </Card>
      </View>

      {/* The day-by-day panels, behind a toggle. Twenty-five stacked charts
          was the wall at the bottom of the page; they are what you open when
          one of the rows above surprises you, not what you scroll past. */}
      <Pressable
        onPress={() => setShowDays((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: showDays }}
        aria-expanded={showDays}
        style={styles.toggle}
      >
        <Text variant="bodyStrong" style={{ color: theme.colors.accentDeep }}>
          {showDays ? 'Hide each measure, day by day ‹' : 'Show each measure, day by day ›'}
        </Text>
      </Pressable>

      {showDays && (
        <View>
          <SectionHeader title="Morning check-in" caption="Each on its own scale, 1–10" />
          <View style={styles.stack}>
            {MORNING_STATE_VARIABLES.map((v) => (
              <VariablePanel
                key={`m-${v.id}`}
                label={v.label}
                question={v.question}
                values={col(`morning_${toColumn(v.id)}` as keyof DailyObservation)}
                min={1}
                max={10}
                inverse={v.inverse}
              />
            ))}
          </View>

          <SectionHeader title="Evening check-in" caption="Each on its own scale, 1–10" />
          <View style={styles.stack}>
            {EVENING_STATE_VARIABLES.map((v) => (
              <VariablePanel
                key={`e-${v.id}`}
                label={v.label}
                question={v.question}
                values={col(`evening_${toColumn(v.id)}` as keyof DailyObservation)}
                min={1}
                max={10}
                inverse={v.inverse}
              />
            ))}
          </View>

          <SectionHeader title="Behaviour" caption="Derived from what you already track" />
          <View style={styles.stack}>
            <VariablePanel
              label="Habit completion"
              question="Share of scheduled habits completed. Blank when none were due."
              values={col('habit_completion_rate')}
              min={0}
              max={1}
              format={asPercent}
            />
            <VariablePanel
              label="Routine completion"
              question="Share of scheduled routines fully completed."
              values={col('routine_completion_rate')}
              min={0}
              max={1}
              format={asPercent}
            />
            <VariablePanel
              label="Task completion"
              question="Share of tasks due that day which were completed."
              values={col('task_completion_rate')}
              min={0}
              max={1}
              format={asPercent}
            />
          </View>

          <SectionHeader
            title="Practices"
            caption="Optional, and never prompted: done or not, per day"
          />
          <View style={styles.stack}>
            <VariablePanel
              label="Gratitude"
              question="Any gratitude written that morning."
              values={boolCol('gratitude_completed')}
              min={0}
              max={1}
              format={asPercent}
            />
            <VariablePanel
              label="Affirmations"
              question="Any affirmation marked as read."
              values={boolCol('affirmations_completed')}
              min={0}
              max={1}
              format={asPercent}
            />
            <VariablePanel
              label="Intention"
              question="An intention was set."
              values={boolCol('intention_present')}
              min={0}
              max={1}
              format={asPercent}
            />
            <VariablePanel
              label="Exercise"
              question="A habit or routine tagged as exercise was completed."
              values={boolCol('exercise_completed')}
              min={0}
              max={1}
              format={asPercent}
            />
            <VariablePanel
              label="Meditation"
              question="A habit or routine tagged as meditation was completed."
              values={boolCol('meditation_completed')}
              min={0}
              max={1}
              format={asPercent}
            />
          </View>

          <Text variant="caption" color="textMuted" style={styles.footnote}>
            Rolling means (7- and 14-day) sit on top of the daily points, never instead of them. A
            rolling line only starts once its window is full. Relationships between these variables
            belong in the exported dataset, not here.
          </Text>
        </View>
      )}
    </View>
  );
}

const SCORE = {
  min: 1,
  max: 10,
  ticks: [
    [1, '1'],
    [5.5, '5.5'],
    [10, '10'],
  ] as [number, string][],
};
const RATE = {
  min: 0,
  max: 1,
  ticks: [
    [0, '0%'],
    [0.5, '50%'],
    [1, '100%'],
  ] as [number, string][],
};

/**
 * One measure as a plot row: its average with an effective-n interval, and,
 * in the detail: its count and its most common answer.
 *
 * The most common answer is the cheapest check there is on a self-report
 * series, and the one the retired wellness check-in failed: about two thirds of
 * its rows sat on the form's defaults, never actually answered. A measure whose
 * modal answer is most of its days is worth a second look before anything is
 * read into its average, so the share is stated rather than flagged, whether
 * it is a steady truth or a thumb on the same spot is not the app's to say.
 */
function overviewRow(
  label: string,
  values: (number | null)[],
  dates: string[],
  kind: 'score' | 'rate',
  note?: string | null,
): ForestRow {
  const observed = values
    .map((value, i) => ({ date: dates[i]!, value }))
    .filter((p): p is { date: string; value: number } => p.value != null);
  const n = observed.length;
  if (n < EVIDENCE_GATES.mean) {
    return {
      key: label,
      label,
      estimate: null,
      figure: `${n}/${EVIDENCE_GATES.mean}`,
      details: [`${n} days so far; an average needs ${EVIDENCE_GATES.mean}.`],
    };
  }
  const m = mean(
    observed.map((p) => p.value),
    effectiveNOfSeries(observed),
  )!;
  // When the days move together so closely that the range is unbounded, the
  // bar spans the whole axis: "could be anywhere" drawn honestly. Collapsing it
  // to the point instead drew the least certain row as the most precise one.
  const axisMin = kind === 'rate' ? 0 : 1;
  const axisMax = kind === 'rate' ? 1 : 10;
  const bounded = Number.isFinite(m.interval.low) && Number.isFinite(m.interval.high);
  const low = bounded ? Math.max(axisMin, m.interval.low) : axisMin;
  const high = bounded ? Math.min(axisMax, m.interval.high) : axisMax;
  const counts = new Map<number, number>();
  for (const p of observed) counts.set(p.value, (counts.get(p.value) ?? 0) + 1);
  const [mode, modeCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!;
  const show = (v: number) => (kind === 'rate' ? `${Math.round(v * 100)}%` : v.toFixed(1));

  return {
    key: label,
    label,
    estimate: {
      value: m.value,
      low,
      high,
      min: axisMin,
      max: axisMax,
      unit: kind === 'rate' ? 'percent' : 'score',
    },
    figure: show(m.value),
    details: [
      bounded
        ? `Consistent with an average anywhere from ${show(low)} to ${show(high)}.`
        : 'These days move together too closely to say where the average sits.',
      kind === 'score'
        ? `${n} days; the most common answer was ${mode} (${modeCount} of ${n}).`
        : `${n} days.`,
      ...(note ? [note] : []),
    ],
  };
}

/** `sleepQuality` → `sleep_quality`, to match the dataset's column names. */
function toColumn(measure: string): string {
  return measure.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

const styles = StyleSheet.create({
  coverage: { marginBottom: spacing['2xl'] },
  // A section is a header plus its panels. The gap above separates the header
  // from what it labels; the one below separates this section from the next,
  // and has to be the larger of the two or the header reads as belonging to the
  // section above it.
  stack: { gap: spacing.md, marginTop: spacing.md, marginBottom: spacing['2xl'] },
  footnote: { marginTop: spacing.md, marginBottom: spacing.xl, lineHeight: 18 },
  plotTitle: { marginBottom: spacing.xs },
  toggle: { paddingVertical: spacing.md, marginBottom: spacing.md },
});
