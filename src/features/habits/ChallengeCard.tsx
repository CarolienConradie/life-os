import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Habit } from '@/types';
import { challengeProgress, formatDate, habitStart, isQuitHabit, todayISO } from '@/utils';

/**
 * A challenge on its habit's screen: how far in, how it is going, and — once
 * its last day has passed — the result, and what next. Carrying on drops the
 * end; the days already counted stay as they were.
 */
export function ChallengeCard({
  habit,
  onKeepGoing,
  onArchive,
}: {
  habit: Habit;
  onKeepGoing: () => void;
  onArchive: () => void;
}) {
  const theme = useTheme();
  const today = todayISO();
  const p = challengeProgress(habit, today);
  if (!p || !habit.endDate) return null;
  const word = isQuitHabit(habit) ? 'clear' : 'kept';

  const heading = p.finished
    ? `Finished: ${p.kept} of ${p.counted} ${word}`
    : p.day === 0
      ? `Starts ${formatDate(habitStart(habit))}`
      : `Day ${p.day} of ${p.length}`;
  const detail = p.finished
    ? `A ${p.length}-day challenge, ended ${formatDate(habit.endDate)}. It is no longer due.`
    : p.day === 0
      ? `A ${p.length}-day challenge. Nothing is due before then.`
      : `${p.counted > 0 ? `${p.kept} of ${p.counted} ${word} so far · ` : ''}ends ${formatDate(habit.endDate)}`;

  return (
    <Card padding={16} style={styles.card}>
      <View style={styles.row}>
        <Ionicons
          name={p.finished ? 'flag' : 'flag-outline'}
          size={18}
          color={theme.colors.accentDeep}
        />
        <View style={{ flex: 1, gap: spacing['2xs'] }}>
          <Text variant="bodyStrong">{heading}</Text>
          <Text variant="caption" color="textMuted">
            {detail}
          </Text>
        </View>
      </View>
      {p.finished && !habit.archived && (
        <View style={styles.actions}>
          <View style={{ flex: 1 }}>
            <Button label="Keep it going" variant="secondary" size="md" onPress={onKeepGoing} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Archive" variant="ghost" size="md" onPress={onArchive} />
          </View>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, alignSelf: 'stretch', marginBottom: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
