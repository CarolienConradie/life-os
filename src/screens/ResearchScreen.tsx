import { useNavigation } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Text } from '@/components/Text';
import { EVENING_STATE_VARIABLES, MORNING_STATE_VARIABLES } from '@/constants/dailyState';
import { spacing } from '@/constants/theme';
import { CoveragePanel, DayShapeCard, VariablePanel } from '@/features';
import { useResearchDataset } from '@/hooks/useResearchDataset';
import { buildDayShape, type DailyObservation, type DayShapeMeasure } from '@/utils';

type WindowKey = '14' | '30' | '90';
const WINDOW_DAYS: Record<WindowKey, number> = { '14': 14, '30': 30, '90': 90 };

const asPercent = (n: number) => `${Math.round(n * 100)}%`;

/**
 * The baseline dashboard.
 *
 * Read-only, and deliberately not the Today dashboard: this is an instrument
 * panel, not part of the daily loop. What it shows and what it refuses to show
 * are both design decisions from the research brief.
 *
 * **No composite score.** There is no wellbeing index here and there should
 * never be one. A single number invites optimising the number, which changes
 * the behaviour being measured before it has even been described.
 *
 * **No correlations, no advice, no nudges.** During baseline the job is to
 * observe. Correlations on a fortnight of autocorrelated self-report produce
 * confident-looking numbers that mean very little, and a suggestion drawn from
 * them would contaminate the baseline it came from. Those belong in Python,
 * after the data exists.
 *
 * **Coverage first.** Nothing below the coverage panel is safe to read without
 * it.
 */
export function ResearchScreen() {
  const navigation = useNavigation();
  const [window, setWindow] = useState<WindowKey>('30');
  const [shapeMeasure, setShapeMeasure] = useState<DayShapeMeasure>('energy');
  const days = WINDOW_DAYS[window];
  const { rows, input } = useResearchDataset(days);
  const dayShape = useMemo(
    () => buildDayShape({ state: input.state, moods: input.moods }, shapeMeasure, days),
    [input.state, input.moods, shapeMeasure, days],
  );

  const col = <K extends keyof DailyObservation>(key: K) =>
    rows.map((r) => r[key] as number | null);

  const boolCol = (key: keyof DailyObservation) =>
    rows.map((r) => (r[key] ? 1 : 0) as number | null);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="caption" color="accentDeep" style={styles.kicker}>
            Baseline
          </Text>
          <Text variant="title">What normal looks like</Text>
          <Text variant="body" color="textMuted" style={styles.sub}>
            Observation only. No score, no suggestions — just the measurements.
          </Text>
        </View>
        <IconButton
          icon="close"
          tone="soft"
          size={18}
          onPress={() => navigation.goBack()}
          accessibilityLabel="Close"
        />
      </View>

      <View style={styles.control}>
        <SegmentedControl<WindowKey>
          value={window}
          onChange={setWindow}
          segments={[
            { value: '14', label: '14 days' },
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
          ]}
        />
      </View>

      <View style={styles.coverage}>
        <CoveragePanel rows={rows} />
      </View>

      <SectionHeader title="Within a day" caption="Morning, check-ins and evening on one clock" />
      <View style={styles.stack}>
        <DayShapeCard shape={dayShape} measure={shapeMeasure} onMeasureChange={setShapeMeasure} />
      </View>

      <SectionHeader title="Morning state" caption="Each on its own scale, 1–10" />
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

      <SectionHeader title="Evening state" caption="Each on its own scale, 1–10" />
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

      <SectionHeader title="Practices" caption="Done or not, per day" />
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
    </Screen>
  );
}

/** `sleepQuality` → `sleep_quality`, to match the dataset's column names. */
function toColumn(measure: string): string {
  return measure.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: spacing.sm,
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  kicker: { fontWeight: '600', marginBottom: spacing.xs },
  sub: { marginTop: spacing['xs+'] },
  control: { marginBottom: spacing.xl },
  coverage: { marginBottom: spacing['2xl'] },
  // A section is a header plus its panels. The gap above separates the header
  // from what it labels; the one below separates this section from the next,
  // and has to be the larger of the two or the header reads as belonging to the
  // section above it.
  stack: { gap: spacing.md, marginTop: spacing.md, marginBottom: spacing['2xl'] },
  footnote: { marginTop: spacing.md, marginBottom: spacing.xl, lineHeight: 18 },
});
