import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Input } from '@/components/Input';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useHabitsStore } from '@/store/habitsStore';
import type { Habit, ISODateString } from '@/types';
import {
  dayAmount,
  formatAmount,
  formatDate,
  isMeasured,
  progressLabel,
  quickAmounts,
  todayISO,
} from '@/utils';

interface HabitAmountSheetProps {
  habit: Habit | null;
  date: ISODateString;
  onClose: () => void;
}

/**
 * Logging an amount: "+500 ml", "+15 min", or any number typed in.
 *
 * Two taps from the ring — open, then a chip — which is the most a measured
 * log should ever ask. The chips are fixed fractions of the target plus, once
 * the day has started, exactly what is left; typing covers everything else.
 */
export function HabitAmountSheet({ habit, date, onClose }: HabitAmountSheetProps) {
  const logAmount = useHabitsStore((s) => s.logAmount);
  const decrement = useHabitsStore((s) => s.decrement);
  // Read the live habit so the total reflects each log.
  const live = useHabitsStore((s) => (habit ? s.habits.find((h) => h.id === habit.id) : null));
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (habit) setTyped('');
  }, [habit]);

  if (!habit || !live || !isMeasured(live)) return null;
  const measure = live.measure;
  const amount = dayAmount(live, date);
  const day = date === todayISO() ? 'Today' : formatDate(date);
  const entries = (live.amountLog ?? []).filter((e) => e.date === date);
  const lastEntry = entries[entries.length - 1];
  const value = Number(typed.replace(',', '.'));
  const valid = typed.trim() !== '' && Number.isFinite(value) && value > 0;

  const log = async (v: number) => {
    await logAmount(live.id, date, v);
    onClose();
  };

  return (
    <SheetOrModal visible onClose={onClose} title={live.name}>
      <View style={styles.body}>
        <Text variant="body" color="textMuted">
          {day} · {progressLabel(amount, measure)}
        </Text>

        <View style={styles.chips}>
          {quickAmounts(measure, amount).map((v) => (
            <Chip key={v} label={`+${formatAmount(v, measure)}`} onPress={() => void log(v)} />
          ))}
        </View>

        <View style={styles.custom}>
          <View style={styles.flex}>
            <Input
              value={typed}
              onChangeText={setTyped}
              placeholder={measure.kind === 'minutes' ? 'Minutes' : `Amount in ${measure.unit}`}
              keyboardType="decimal-pad"
              accessibilityLabel={`Amount to log, in ${measure.unit}`}
              onSubmitEditing={() => valid && void log(value)}
            />
          </View>
          <Button
            label="Add"
            size="md"
            fullWidth={false}
            disabled={!valid}
            onPress={() => valid && void log(value)}
          />
        </View>

        {lastEntry && (
          <Button
            label={`Take off the last (+${formatAmount(lastEntry.value, measure)})`}
            variant="ghost"
            size="md"
            icon="remove"
            onPress={async () => {
              await decrement(live.id, date);
              onClose();
            }}
          />
        )}
      </View>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  // Sheets pad their own content, as the skip sheet does.
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  custom: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
});
