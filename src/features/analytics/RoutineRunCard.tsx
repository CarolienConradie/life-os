import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { RoutineDay, RoutineOutcome } from '@/utils';
import { type Finding, waitingLabel } from '@/utils';

interface RoutineRunCardProps {
  name: string;
  /** The window's days, oldest first — drawn as one cell each. */
  days: RoutineDay[];
  /** This routine's findings, in the order they should be read. */
  findings: Finding[];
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
export function RoutineRunCard({ name, days, findings }: RoutineRunCardProps) {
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
        // Today, undecided. Lighter than untouched because it is not a miss —
        // the day has simply not finished having an outcome.
        return { backgroundColor: theme.colors.backgroundDim, opacity: 0.4 };
      default:
        return { backgroundColor: theme.colors.backgroundDim };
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

      {findings.map((f) => (
        <View key={f.id} style={styles.finding}>
          {f.ready ? (
            <>
              <Text variant="body" color="textSecondary">
                {f.statement}{' '}
                <Text variant="caption" color="textFaint">
                  n={f.n}
                </Text>
              </Text>
              {/* The claim, how far it could move, then what it was made of —
                  the same order `FindingCard` uses. A rate from eleven mornings
                  and a rate from a hundred look identical without it. */}
              {f.precision && (
                <Text variant="caption" color="textMuted">
                  {f.precision}
                </Text>
              )}
              {f.detail && (
                <Text variant="caption" color="textFaint">
                  {f.detail}
                </Text>
              )}
            </>
          ) : (
            // Same rule as `FindingCard`: the wait is shown, never a blank, and
            // never a number standing in for one.
            <Text variant="body" color="textFaint">
              {f.blocked ??
                `${shortTitle(f.title, name)} — ${waitingLabel(f)} (${f.n} of ${f.needed}).`}
            </Text>
          )}
        </View>
      ))}
    </Card>
  );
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
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendSwatch: { width: 8, height: 8, borderRadius: radius.full },
  finding: { gap: 2 },
});
