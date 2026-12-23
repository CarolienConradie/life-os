import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { HabitIcon } from '@/components/HabitIcon';
import { Input } from '@/components/Input';
import { Pressable } from '@/components/Pressable';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { Habit, RoutineStep } from '@/types';
import { canStack, formatAmount, isMeasured } from '@/utils';

interface StepHabitSheetProps {
  /** The step being linked, or null when closed. */
  step: { title: string; durationMinutes?: number; habit?: RoutineStep['habit'] } | null;
  habits: Habit[];
  onPick: (link: RoutineStep['habit'] | undefined) => void;
  onClose: () => void;
}

/**
 * Which habit a routine step counts toward (habit stacking).
 *
 * One tap for a habit counted in taps or in minutes: a step in minutes counts
 * its own length. A habit measured in an amount asks once how much the step is
 * worth ("1 glass = 250 ml"), because nothing else could say.
 */
export function StepHabitSheet({ step, habits, onPick, onClose }: StepHabitSheetProps) {
  const theme = useTheme();
  const [askingFor, setAskingFor] = useState<Habit | null>(null);
  const [amount, setAmount] = useState('');
  if (!step) return null;

  const close = () => {
    setAskingFor(null);
    setAmount('');
    onClose();
  };
  const pick = (link: RoutineStep['habit'] | undefined) => {
    onPick(link);
    close();
  };
  const name = step.title.trim() || 'this step';
  const options = habits.filter(canStack);

  const worth = (habit: Habit): string => {
    if (!isMeasured(habit)) {
      // A habit counted several times gets one tap from the step, not the day.
      const target = Math.max(1, habit.targetPerPeriod);
      return target > 1 ? `Counts one of ${target}` : 'Counts as done for the day';
    }
    if (habit.measure.kind === 'minutes') {
      return step.durationMinutes
        ? `Counts this step’s ${step.durationMinutes} min`
        : 'Give this step a length to count its minutes';
    }
    const set = step.habit?.id === habit.id ? step.habit.amount : undefined;
    return set
      ? `Counts ${formatAmount(set, habit.measure)}`
      : `Asks how much, in ${habit.measure.unit}`;
  };

  return (
    <SheetOrModal visible={!!step} onClose={close} title="Counts toward a habit" scroll>
      <View style={styles.body}>
        <Text variant="caption" color="textMuted" style={styles.hint}>
          Ticking {name} logs the habit for the day; un-ticking takes it back. Skipping the step
          leaves the habit alone.
        </Text>

        {askingFor && isMeasured(askingFor) ? (
          <View style={styles.ask}>
            <Input
              label={`How much is ${name} worth toward ${askingFor.name}? (${askingFor.measure.unit})`}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              autoFocus
            />
            <Button
              label="Count it"
              onPress={() => {
                const value = Number(amount.replace(',', '.'));
                if (value > 0) pick({ id: askingFor.id, amount: value });
              }}
              disabled={!(Number(amount.replace(',', '.')) > 0)}
            />
          </View>
        ) : (
          <>
            <Row
              icon={
                <Ionicons name="remove-circle-outline" size={20} color={theme.colors.textMuted} />
              }
              title="None"
              subtitle="Just a step"
              selected={!step.habit}
              onPress={() => pick(undefined)}
            />
            {options.map((habit) => (
              <Row
                key={habit.id}
                icon={<HabitIcon icon={habit.icon} size={20} color={habit.color} />}
                title={habit.name}
                subtitle={worth(habit)}
                selected={step.habit?.id === habit.id}
                onPress={() => {
                  if (isMeasured(habit) && habit.measure.kind === 'amount') {
                    setAmount(
                      step.habit?.id === habit.id && step.habit.amount
                        ? String(step.habit.amount)
                        : '',
                    );
                    setAskingFor(habit);
                    return;
                  }
                  pick({ id: habit.id });
                }}
              />
            ))}
            {options.length === 0 && (
              <Text variant="caption" color="textMuted">
                No habits to count toward yet.
              </Text>
            )}
          </>
        )}
      </View>
    </SheetOrModal>
  );
}

function Row({
  icon,
  title,
  subtitle,
  selected,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      accessibilityState={{ selected }}
      aria-pressed={selected}
      style={({ pressed }) => [
        styles.row,
        {
          borderColor: selected ? theme.colors.accent : theme.colors.border,
          backgroundColor: theme.colors.surface,
        },
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: theme.colors.backgroundDim }]}>{icon}</View>
      <View style={styles.rowText}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {selected && <Ionicons name="checkmark" size={18} color={theme.colors.accentDeep} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.md },
  hint: { marginBottom: spacing.xs },
  ask: { gap: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    padding: spacing['md+'],
    borderRadius: radius.md,
    borderWidth: 1,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1 },
});
