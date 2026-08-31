import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Heatmap } from '@/components/Heatmap';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { DailyStateCheckIn, ISODateString, MoodCheckIn } from '@/types';
import { addDays, todayISO } from '@/utils';

interface LoggingCalendarCardProps {
  state: DailyStateCheckIn[];
  moods: MoodCheckIn[];
  weeks?: number;
}

/**
 * What you recorded, day by day — the instrument's own log rather than yours.
 *
 * Sequential encoding on a single hue, because the quantity is a magnitude
 * (nothing / one moment / two / all three) with a natural order and no
 * meaningful midpoint. A categorical palette here would imply the three moments
 * are different *kinds* of day rather than more or less of the same thing.
 *
 * This is the one place in the app where a streak is honest. A streak of
 * completed habits invites gaming the habit; a streak of *recording* invites
 * recording, which is the behaviour this screen actually depends on — and the
 * gaps are the point as much as the runs, because everything above this card is
 * only as readable as the days behind it.
 */
export function LoggingCalendarCard({ state, moods, weeks = 12 }: LoggingCalendarCardProps) {
  const theme = useTheme();

  const { intensity, logged, total } = useMemo(() => {
    // The grid runs whole weeks back from the Monday of the oldest week, so the
    // count underneath has to use the same span. Counting every stored entry
    // gave "78 of the last 35 days", which is not a mistake a reader can
    // explain away.
    const total = weeks * 7;
    const first = addDays(todayISO(), -(total - 1));
    const slots = new Map<ISODateString, Set<string>>();
    const mark = (date: ISODateString, slot: string) => {
      if (date < first) return;
      const cur = slots.get(date);
      if (cur) cur.add(slot);
      else slots.set(date, new Set([slot]));
    };
    for (const entry of state) {
      // A row with every measure blank is a ritual that was opened, not one
      // that was answered, and counting it would overstate coverage.
      const answered = entry.mood != null || entry.energy != null || entry.stress != null;
      if (answered) mark(entry.eventDate, entry.slot);
    }
    for (const m of moods) mark(m.date, 'checkin');

    return {
      intensity: (date: ISODateString) => (slots.get(date)?.size ?? 0) / 3,
      logged: slots.size,
      total,
    };
  }, [state, moods, weeks]);

  return (
    <Card padding={18} style={styles.card}>
      <View>
        <Text variant="bodyStrong">What you recorded</Text>
        <Text variant="caption" color="textMuted">
          {logged} of the last {total} days · darker means more of the day captured
        </Text>
      </View>

      <Heatmap getIntensity={intensity} weeks={weeks} color={theme.colors.accent} />

      <Text variant="caption" color="textFaint" style={styles.footnote}>
        Morning, check-in and evening count separately. Gaps are not failures — but everything above
        this card is only as readable as the days behind it.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  footnote: { lineHeight: 16 },
});
