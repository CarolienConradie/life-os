import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { thinnestWeekdayLabel, type WeekdayMeasure, type WeekdayProfile } from '@/utils';

interface WeekdayProfileCardProps {
  profile: WeekdayProfile;
  measure: WeekdayMeasure;
  onMeasureChange: (m: WeekdayMeasure) => void;
  /** Hide the card's own measure switch — see `DayShapeCard`. */
  showMeasureControl?: boolean;
}

/** Bar height, in points, for the tallest possible value. */
const PLOT_HEIGHT = 96;

/**
 * The week, one bar per day.
 *
 * A bar chart because the job is *magnitude across a categorical axis* — seven
 * named days that have no order beyond convention. A line would imply that
 * Tuesday flows into Wednesday, which is the one thing a weekday profile is not
 * saying: these are seven separate piles of days, stacked by name.
 *
 * The scale starts at the lowest bar rather than at zero, and says so. A 1–10
 * self-report has no meaningful zero — nobody has ever felt zero mood — so a
 * zero baseline would spend nine tenths of the plot on a region no observation
 * can occupy, and flatten the difference that is the whole point. The floor is
 * labelled so the compression is visible rather than sly.
 *
 * No verdict colours. One hue for every bar, with the named high and low picked
 * out by weight and a direct label, not by red and green.
 */
export function WeekdayProfileCard({
  profile,
  measure,
  onMeasureChange,
  showMeasureControl = true,
}: WeekdayProfileCardProps) {
  const theme = useTheme();

  const values = profile.bars.map((b) => b.mean).filter((v): v is number => v != null);
  const min = values.length ? Math.floor(Math.min(...values) * 2) / 2 : 0;
  const max = values.length ? Math.ceil(Math.max(...values) * 2) / 2 : 10;
  const span = Math.max(max - min, 0.5);

  return (
    <Card padding={18} style={styles.card}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Your week, by day</Text>
          <Text variant="caption" color="textMuted">
            {profile.n} days · one vote per day
          </Text>
        </View>
      </View>

      {showMeasureControl && (
        <SegmentedControl<WeekdayMeasure>
          value={measure}
          onChange={onMeasureChange}
          segments={[
            { value: 'mood', label: 'Mood' },
            { value: 'energy', label: 'Energy' },
            { value: 'stress', label: 'Stress' },
          ]}
        />
      )}

      {profile.drawable ? (
        <>
          <View style={styles.plot}>
            {profile.bars.map((bar) => {
              const height =
                bar.mean == null ? 0 : Math.max(3, ((bar.mean - min) / span) * PLOT_HEIGHT);
              const named =
                profile.nameable &&
                (bar.weekday === profile.highest?.weekday ||
                  bar.weekday === profile.lowest?.weekday);
              return (
                <View key={bar.weekday} style={styles.barColumn}>
                  <Text variant="caption" color={named ? 'text' : 'textFaint'}>
                    {bar.mean == null ? '—' : bar.mean.toFixed(1)}
                  </Text>
                  <View style={styles.barTrack}>
                    <View
                      // One hue throughout; the named high and low are simply
                      // at full strength. `accentSoft` was the obvious choice
                      // for the rest and the wrong one — on the dark theme it
                      // sits a hair off the card and the un-named days read as
                      // missing rather than ordinary.
                      style={[
                        styles.bar,
                        {
                          height,
                          backgroundColor: theme.colors.accent,
                          opacity: named ? 1 : 0.45,
                        },
                      ]}
                    />
                  </View>
                  <Text variant="caption" color={named ? 'textSecondary' : 'textMuted'}>
                    {bar.label}
                  </Text>
                </View>
              );
            })}
          </View>

          <Text variant="caption" color="textFaint" style={styles.footnote}>
            {profile.nameable
              ? `Highest on ${profile.highest?.label}, lowest on ${profile.lowest?.label}. Scale starts at ${min.toFixed(
                  1,
                )}, not zero.`
              : `Scale starts at ${min.toFixed(1)}, not zero. Thinnest so far: ${thinnestWeekdayLabel(
                  profile,
                )} — ${profile.thinnest.shortfall} more of ${
                  profile.thinnest.labels.length === 1 ? 'it' : 'each'
                } before a highest or lowest day is named.`}
          </Text>
        </>
      ) : (
        <View style={[styles.waiting, { borderColor: theme.colors.borderSoft }]}>
          <Text variant="body" color="textFaint">
            Needs four of each weekday before the shape means anything.
          </Text>
          <Text variant="caption" color="textFaint">
            Thinnest so far: {thinnestWeekdayLabel(profile)}.
          </Text>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center' },
  plot: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  barColumn: { flex: 1, alignItems: 'center', gap: spacing['2xs'] },
  barTrack: { height: PLOT_HEIGHT, justifyContent: 'flex-end' },
  bar: { width: 22, borderTopLeftRadius: radius.sm, borderTopRightRadius: radius.sm },
  footnote: { lineHeight: 16 },
  waiting: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing['2xs'],
  },
});
