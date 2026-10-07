import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Finding } from '@/utils';

interface AdherenceListProps {
  /** One finding per habit, from `buildFindings`. */
  findings: Finding[];
}

/** Pull "29 of 30" back out of the finding's sentence. The statement is the
 *  canonical wording and stays that way; this only needs the two numbers to
 *  draw a bar, and re-deriving them here would mean two places that could
 *  disagree about what "logged" counts. */
function parseRate(statement: string | null): { done: number; total: number } | null {
  const match = statement?.match(/(\d+) of (\d+)/);
  if (!match) return null;
  return { done: Number(match[1]), total: Number(match[2]) };
}

/**
 * Pull "17% to 49%" back out of the precision sentence, for the band drawn on
 * the bar. Same contract as `parseRate`: the sentence stays canonical and this
 * only needs the two numbers, so there is one place that decides what the
 * interval is rather than two that can disagree.
 */
function parseBand(precision: string | null): { low: number; high: number } | null {
  const match = precision?.match(/(\d+)% to (\d+)%/);
  if (!match) return null;
  return { low: Number(match[1]) / 100, high: Number(match[2]) / 100 };
}

/**
 * Every habit's adherence as one short list instead of one card each.
 *
 * Five habits meant five cards, each with a title, a sentence and a footnote —
 * roughly a screen and a half to say five numbers that are only interesting
 * next to each other. A row with a bar reads as a comparison at a glance, which
 * is the actual question ("which of these is slipping?"), and the sentence is
 * still there underneath for the one you stop on.
 *
 * Habits still waiting for their gate keep a row, greyed, with the count so
 * far — the same rule as everywhere else on this screen.
 */
export function AdherenceList({ findings }: AdherenceListProps) {
  const theme = useTheme();

  if (findings.length === 0) {
    return (
      <Card padding={18}>
        <Text variant="body" color="textMuted">
          No habits scheduled in this window.
        </Text>
      </Card>
    );
  }

  return (
    <Card padding={18} style={styles.card}>
      {findings.map((finding, i) => {
        const rate = parseRate(finding.statement);
        const band = parseBand(finding.precision);
        const share = rate ? rate.done / rate.total : finding.n / finding.needed;
        return (
          <View
            key={finding.id}
            style={[
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth },
              { borderTopColor: theme.colors.borderSoft },
            ]}
          >
            <View style={styles.labels}>
              <Text variant="body" numberOfLines={1} style={styles.name}>
                {finding.title}
              </Text>
              <Text variant="bodyStrong" color={finding.ready ? 'text' : 'textFaint'}>
                {rate ? `${Math.round(share * 100)}%` : `${finding.n}/${finding.needed}`}
              </Text>
            </View>

            <View style={[styles.track, { backgroundColor: theme.colors.backgroundDim }]}>
              {/* The interval, drawn behind the bar. A row that showed 48% and
                  nothing else gave a habit done in two long runs and one done
                  every other day the same picture; the band is where they stop
                  looking alike, and it is the whole reason the bar is worth
                  reading rather than the number alone. */}
              {band && finding.ready && (
                <View
                  style={[
                    styles.band,
                    {
                      left: `${band.low * 100}%`,
                      width: `${Math.max(1, (band.high - band.low) * 100)}%`,
                      backgroundColor: theme.colors.accent,
                    },
                  ]}
                />
              )}
              <View
                style={[
                  styles.fill,
                  {
                    width: `${Math.min(100, Math.max(2, share * 100))}%`,
                    backgroundColor: theme.colors.accent,
                    // A bar for a habit still below its gate is a preview of a
                    // number, not the number — it reads as provisional rather
                    // than as a low score.
                    opacity: finding.ready ? 1 : 0.35,
                  },
                ]}
              />
            </View>

            <Text variant="caption" color="textFaint" numberOfLines={2}>
              {/* `finding.unit`, not a hardcoded "scheduled days": a habit
                  counted in weeks or in sessions-per-day says so, and "180 of
                  216 scheduled days" for eight glasses a day was a month that
                  does not exist. */}
              {finding.ready
                ? `${rate?.done ?? finding.n} of ${rate?.total ?? finding.needed} ${finding.unit}${
                    band
                      ? ` · anywhere from ${Math.round(band.low * 100)}% to ${Math.round(band.high * 100)}%`
                      : ''
                  }`
                : `${finding.n} of ${finding.needed} ${finding.unit} so far`}
            </Text>
            {/* What the misses were made of and how the days fell — the two
                things a rate on its own hides. The list showed only the rate,
                so a habit nobody thought about for a fortnight and one set
                aside twice on purpose rendered identically, and the longest
                run never reached the screen at all. */}
            {finding.ready && finding.detail && (
              <Text variant="caption" color="textFaint" style={styles.detail}>
                {finding.detail}
              </Text>
            )}
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 0 },
  row: { paddingVertical: spacing['md+'], gap: spacing.xs },
  labels: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  name: { flex: 1 },
  track: { height: 6, borderRadius: radius.full, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.full },
  // Faint, and behind the bar: the range is context for the number, not a
  // second number competing with it.
  band: { position: 'absolute', top: 0, height: 6, opacity: 0.22 },
  detail: { lineHeight: 17 },
});
