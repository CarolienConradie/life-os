import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { ISODateString } from '@/types';
import {
  buildRitualHistory,
  type Ritual,
  ritualCoverage,
  type RitualDay,
  type RitualStatus,
  ritualStreak,
  shortWeekday,
} from '@/utils';

const DAYS = 14;

interface RitualHistoryCardProps {
  /** Morning check-ins (recorded state), not written gratitude, see
   *  `RitualHistoryInput`. */
  morningCheckIns: { date: ISODateString }[];
  checkIns?: { date: ISODateString }[];
  eveningCheckIns: { date: ISODateString }[];
  skips: Record<string, Ritual[]>;
  today: ISODateString;
  /** Open a ritual for a specific date, only called for `open` days. */
  onOpen: (ritual: Ritual, date: ISODateString) => void;
}

/**
 * Two weeks of ritual coverage, with the still-open days tappable so a missed
 * morning or evening can be caught up.
 *
 * This is a **coverage** display, not a scoreboard. During baseline the point is
 * to know how complete the dataset is, not to be encouraged, so there is no
 * celebration when the run grows, no warning when it is about to lapse, and no
 * target to hit. The streak is stated the way any other observation is.
 */
export function RitualHistoryCard({
  morningCheckIns,
  checkIns,
  eveningCheckIns,
  skips,
  today,
  onOpen,
}: RitualHistoryCardProps) {
  const theme = useTheme();
  const history = buildRitualHistory(
    { morningCheckIns, checkIns, eveningCheckIns, skips, today },
    DAYS,
  );

  // Oldest → newest reads naturally left to right on a timeline.
  const days = [...history].reverse();

  const rows: { ritual: Ritual; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { ritual: 'morning', label: 'Morning', icon: 'partly-sunny-outline' },
    { ritual: 'midday', label: 'Check-in', icon: 'happy-outline' },
    { ritual: 'evening', label: 'Evening', icon: 'moon-outline' },
  ];

  function toneFor(status: RitualStatus): { background: string; border?: string } {
    switch (status) {
      case 'done':
        return { background: theme.colors.accent };
      case 'skipped':
        // Visibly different from a miss: a decision was recorded.
        return { background: theme.colors.backgroundDim, border: theme.colors.textFaint };
      case 'open':
        return { background: 'transparent', border: theme.colors.accent };
      case 'missed':
        return { background: theme.colors.track };
    }
  }

  return (
    <Card padding={16} style={styles.card}>
      <View style={styles.header}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          Check-in history
        </Text>
        <Text variant="caption" color="textMuted">
          Last {DAYS} days
        </Text>
      </View>

      {rows.map(({ ritual, label, icon }) => {
        const streak = ritualStreak(history, ritual);
        const coverage = ritualCoverage(history, ritual);
        return (
          <View key={ritual} style={styles.row}>
            <View style={styles.rowHead}>
              <Ionicons name={icon} size={14} color={theme.colors.textMuted} />
              <Text variant="caption" color="textMuted" style={{ flex: 1 }}>
                {label}
              </Text>
              <Text variant="caption" color="textMuted">
                {streak > 0 ? `${streak} in a row · ` : ''}
                {coverage == null ? '–' : `${Math.round(coverage * 100)}% logged`}
              </Text>
            </View>

            <View style={styles.track}>
              {days.map((day: RitualDay) => {
                const status = day[ritual];
                const tone = toneFor(status);
                const openable = status === 'open';
                return (
                  <Pressable
                    key={day.date}
                    disabled={!openable}
                    onPress={() => onOpen(ritual, day.date)}
                    hitSlop={{ top: 10, bottom: 10 }}
                    style={styles.cellHit}
                    accessibilityRole={openable ? 'button' : 'image'}
                    accessibilityLabel={`${label} ${day.date}: ${status}${
                      openable ? '. Tap to complete.' : ''
                    }`}
                  >
                    <View
                      style={[
                        styles.cell,
                        {
                          backgroundColor: tone.background,
                          borderColor: tone.border ?? 'transparent',
                          borderWidth: tone.border ? 1 : 0,
                        },
                      ]}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}

      <View style={styles.axis}>
        <Text variant="caption" color="textMuted">
          {shortWeekday(days[0]!.date)}
        </Text>
        <Text variant="caption" color="textMuted">
          Today
        </Text>
      </View>

      <View style={styles.legend}>
        {[
          { label: 'Logged', background: theme.colors.accent },
          { label: 'Open, tap to add', background: 'transparent', border: theme.colors.accent },
          {
            label: 'Skipped',
            background: theme.colors.backgroundDim,
            border: theme.colors.textFaint,
          },
          { label: 'Missed', background: theme.colors.track },
        ].map((item) => (
          <View key={item.label} style={styles.legendItem}>
            <View
              style={[
                styles.legendSwatch,
                {
                  backgroundColor: item.background,
                  borderColor: item.border ?? 'transparent',
                  borderWidth: item.border ? 1 : 0,
                },
              ]}
            />
            <Text variant="caption" color="textMuted">
              {item.label}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing['md+'] },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  row: { gap: spacing['xs+'] },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: spacing['xs+'] },
  track: { flexDirection: 'row', gap: spacing.xs },
  cellHit: { flex: 1 },
  cell: { height: 22, borderRadius: radius.xs, width: '100%' },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendSwatch: { width: 10, height: 10, borderRadius: 3 },
});
