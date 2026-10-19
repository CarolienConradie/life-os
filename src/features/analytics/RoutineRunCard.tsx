import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Finding, RoutineDay, RoutineOutcome } from '@/utils';

import { FindingRow } from './FindingRow';
import { Dumbbell, type DumbbellRow } from './viz/Dumbbell';
import { ForestPlot, type ForestRow } from './viz/ForestPlot';

interface RoutineRunCardProps {
  name: string;
  /** The window's days, oldest first — drawn as one cell each. */
  days: RoutineDay[];
  /** This routine's findings, in the order they should be read. */
  findings: Finding[];
  /** Steps with enough timed runs, for the planned-against-usual chart. */
  steps?: DumbbellRow[];
  /** Each step's done rate on the runs that began, in step order. */
  stepRates?: ForestRow[];
}

/**
 * One routine's window: a strip of days, then what the days add up to.
 *
 * The strip is the point of the card. A rate — "run on 14 of 21" — is a summary
 * of a shape, and the shape is usually the more useful half: three skipped days
 * in a row is a week that went wrong, and three scattered across a month is
 * ordinary life, and both report as 14 of 21. Five outcomes get five weights of
 * the same colour rather than five different colours, because a colour scale
 * with green and red in it turns an observation into a verdict, which
 * `docs/ANALYTICS-PLAN.md` §3 rules out.
 */
export function RoutineRunCard({ name, days, findings, steps, stepRates }: RoutineRunCardProps) {
  const theme = useTheme();

  /** Five outcomes, one hue. Fill weight carries how much of the day the
   *  routine actually took up, which is the only ordering that is a fact rather
   *  than a judgement. */
  const cellStyle = (outcome: RoutineOutcome) => {
    switch (outcome) {
      case 'finished':
        return { backgroundColor: theme.colors.accent };
      case 'started':
        return { backgroundColor: theme.colors.accent, opacity: 0.5 };
      case 'replaced':
        // Drawn as an outline: the slot was used, by something else.
        return {
          backgroundColor: 'transparent',
          borderWidth: 1,
          borderColor: theme.colors.accent,
        };
      case 'skipped':
        return { backgroundColor: theme.colors.textFaint, opacity: 0.45 };
      case 'pending':
        // Today, undecided: an outline, because it is not a miss — the day has
        // not finished having an outcome. A faint fill vanished on the dark
        // theme, which made today look like a gap in the strip.
        return {
          backgroundColor: 'transparent',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.colors.textFaint,
        };
      default:
        // Untouched is a miss, so it has to be seen. `backgroundDim` was
        // within a shade of the card on the dark theme — a month of misses
        // drew as an empty strip.
        return { backgroundColor: theme.colors.border };
    }
  };

  return (
    <Card padding={16} style={styles.card}>
      <View style={styles.head}>
        <Text variant="bodyStrong" style={styles.title} numberOfLines={1}>
          {name}
        </Text>
        <Text variant="caption" color="textFaint">
          {days.length} day{days.length === 1 ? '' : 's'}
        </Text>
      </View>

      <View style={styles.strip}>
        {days.map((d) => (
          <View
            key={d.date}
            accessibilityLabel={`${d.date}: ${d.outcome}`}
            style={[styles.cell, cellStyle(d.outcome)]}
          />
        ))}
      </View>

      <View style={styles.legend}>
        {(
          [
            ['finished', 'finished'],
            ['started', 'begun'],
            ['replaced', 'replaced'],
            ['skipped', 'skipped'],
            ['untouched', 'untouched'],
            // Only while there is one, which is only ever today.
            ...(days.some((d) => d.outcome === 'pending')
              ? ([['pending', 'today, not yet']] as [RoutineOutcome, string][])
              : []),
          ] as [RoutineOutcome, string][]
        ).map(([outcome, label]) => (
          <View key={outcome} style={styles.legendItem}>
            <View style={[styles.legendSwatch, cellStyle(outcome)]} />
            <Text variant="caption" color="textFaint">
              {label}
            </Text>
          </View>
        ))}
      </View>

      {/* One row per finding, each on its own scale: a run rate is a share,
          a start is minutes against the plan, a stopping point is a step. The
          claim and its interval sit behind the row, a tap away. */}
      <View>
        {findings.map((f, i) => (
          <FindingRow
            key={f.id}
            finding={f}
            label={rowLabel(f.id, shortTitle(f.title, name))}
            divider={i > 0}
            // A start time is read against the plan, so the plan is marked.
            reference={f.id.startsWith('routine-punctuality') ? 0 : undefined}
          />
        ))}
      </View>

      {/* Every step on one axis, finished runs included: a step skipped on
          most mornings that still finish never shows up as a stopping point. */}
      {stepRates && stepRates.length > 0 && (
        <View style={styles.steps}>
          <Text variant="caption" color="textMuted">
            Each step, done once a run began
          </Text>
          <ForestPlot rows={stepRates} min={0} max={1} ticks={RATE_TICKS} />
        </View>
      )}

      {steps && steps.length > 0 && (
        <View style={styles.steps}>
          <Text variant="caption" color="textMuted">
            Each step, planned against usual
          </Text>
          <Dumbbell rows={steps} unit="min" />
        </View>
      )}
    </Card>
  );
}

const RATE_TICKS: [number, string][] = [
  [0, '0%'],
  [0.5, '50%'],
  [1, '100%'],
];

/** Short names for a routine's rows, inside a card that already names it. */
const ROW_LABELS: [string, string][] = [
  ['routine-adherence', 'Runs'],
  ['routine-punctuality', 'Starts on time'],
  ['routine-finish', 'Finishes once begun'],
  ['routine-stop', 'Where it stops'],
  ['routine-length', 'How long it takes'],
  ['routine-swaps', 'What runs instead'],
  ['routine-skipreasons', 'Why it was skipped'],
];

function rowLabel(id: string, fallback: string): string {
  return ROW_LABELS.find(([prefix]) => id.startsWith(prefix))?.[1] ?? fallback;
}

/** Findings are titled "Morning — starting on time" so they read standalone in
 *  a flat list; inside the routine's own card the name is already the heading,
 *  so it is dropped rather than printed twice on every line. */
function shortTitle(title: string, name: string): string {
  const prefix = `${name} — `;
  const rest = title.startsWith(prefix) ? title.slice(prefix.length) : title;
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  title: { flex: 1 },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['2xs'] },
  cell: { width: spacing['sm+'], height: spacing.lg, borderRadius: spacing['2xs'] },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['md+'] },
  steps: { gap: spacing.xs, marginTop: spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendSwatch: { width: 8, height: 8, borderRadius: radius.full },
});
