import React from 'react';
import { StyleSheet, View } from 'react-native';

import { SectionHeader } from '@/components/SectionHeader';
import { Text } from '@/components/Text';
import { EVENING_STATE_VARIABLES, MORNING_STATE_VARIABLES } from '@/constants/dailyState';
import { spacing } from '@/constants/theme';
import type { DailyObservation } from '@/utils';

import { CoveragePanel } from '../research/CoveragePanel';
import { VariablePanel } from '../research/VariablePanel';

interface BaselineDetailProps {
  rows: DailyObservation[];
}

const asPercent = (n: number) => `${Math.round(n * 100)}%`;

/**
 * The audit, in full: coverage, then every measured variable's descriptives.
 *
 * This was its own screen ("Baseline"), sitting beside Analytics in the nav and
 * asking the reader to choose between two pages before knowing which question
 * they had. The *jobs* are still distinct — Analytics states findings, this
 * audits whether the dataset behind them is trustworthy — but that is a reading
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

  return (
    <View>
      <View style={styles.coverage}>
        <CoveragePanel rows={rows} />
      </View>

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
        caption="Optional, and never prompted — done or not, per day"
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

      <Text variant="caption" color="textFaint" style={styles.footnote}>
        Rolling means (7- and 14-day) sit on top of the daily points, never instead of them. A
        rolling line only starts once its window is full. Relationships between these variables
        belong in the exported dataset, not here.
      </Text>
    </View>
  );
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
});
