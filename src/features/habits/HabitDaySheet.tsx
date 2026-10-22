import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useHabitsStore } from '@/store/habitsStore';
import { logTap } from '@/store/usageLog';
import type { Habit, ISODateString } from '@/types';
import {
  completionsOn,
  dayAmount,
  formatLongDate,
  isMeasured,
  isPausedOn,
  isPeriodComplete,
  isQuitHabit,
  isScheduledOn,
  isSpanCadence,
  paceLabel,
  progressLabel,
  skipOn,
  slipsOn,
  slipsWord,
  todayISO,
} from '@/utils';

import { HabitNoteField } from './HabitNoteField';

interface HabitDaySheetProps {
  habit: Habit | null;
  date: ISODateString | null;
  onClose: () => void;
  /** Hand over to the skip sheet for this day — reasons and notes live there. */
  onSkip: () => void;
  /** Hand over to the amount sheet for this day, on a measured habit. */
  onMeasure?: () => void;
}

/**
 * One day of one habit, opened from the heatmap: what was recorded, and the
 * controls to change it.
 *
 * Before this, a day older than the Habits tab's fourteen-day strip could not
 * be touched at all, and the heatmap and the history table were read-only. A
 * day logged here is back-dated like any catch-up — done, with no claim about
 * the time — so it never rewrites how another day reads.
 */
export function HabitDaySheet({ habit, date, onClose, onSkip, onMeasure }: HabitDaySheetProps) {
  const increment = useHabitsStore((s) => s.increment);
  const decrement = useHabitsStore((s) => s.decrement);
  const fillDate = useHabitsStore((s) => s.fillDate);
  const clearDate = useHabitsStore((s) => s.clearDate);
  // Read the live habit so the sheet reflects each tap.
  const live = useHabitsStore((s) => (habit ? s.habits.find((h) => h.id === habit.id) : null));

  if (!habit || !date || !live) return null;
  if (isQuitHabit(live)) return <QuitDay habit={live} date={date} onClose={onClose} />;

  const target = Math.max(1, live.targetPerPeriod);
  const count = completionsOn(live, date);
  const skip = skipOn(live, date);
  const done = isPeriodComplete(live, date);
  // A span habit's target is across its week, month or stretch: a day holds
  // some of it, and is "done" only in the sense that something was logged.
  const spanned = isSpanCadence(live.cadence);
  const scheduled = spanned || isScheduledOn(live, date);
  const dayDone = spanned ? count > 0 : done;
  const reason = live.skips?.find((s) => s.date === date)?.reason;
  const unit = live.unit ? ` ${live.unit}` : '';
  const title = date === todayISO() ? 'Today' : formatLongDate(new Date(`${date}T00:00:00`));
  // Each control here that adds to the day is a tick, as on the Habits tab.
  const tick = (log: (id: string, date: string) => Promise<void>) => {
    logTap('habit.tick');
    void log(live.id, date);
  };

  const measured = isMeasured(live);
  const amount = measured ? dayAmount(live, date) : 0;
  const status = skip
    ? `Skipped — ${skip === 'excused' ? 'excused' : 'owned as a miss'}${reason ? ` · ${reason.replace(/_/g, ' ')}` : ''}.`
    : measured && (amount > 0 || count > 0)
      ? `${progressLabel(amount, live.measure!)}${done ? ' — done.' : '.'}`
      : count > 0
        ? spanned
          ? `${count > 1 ? `${count} logged` : 'Logged'}. ${paceLabel(live, date)}.`
          : target > 1
            ? `${count} of ${target}${unit}${done ? ' — done.' : '.'}`
            : 'Done.'
        : isPausedOn(live, date)
          ? 'Paused — off the schedule this day.'
          : spanned
            ? `Nothing logged this day. ${paceLabel(live, date)}.`
            : scheduled
              ? 'Nothing recorded.'
              : 'Not a scheduled day for this habit.';

  return (
    <SheetOrModal visible onClose={onClose} title={live.name}>
      <View style={styles.body}>
        <Text variant="heading">{title}</Text>
        <Text variant="body" color="textMuted">
          {status}
        </Text>

        {measured ? (
          <View style={styles.stepper}>
            {amount > 0 && (
              <IconButton
                icon="remove"
                tone="soft"
                onPress={() => void decrement(live.id, date)}
                accessibilityLabel={`Take off the last amount on ${title}`}
              />
            )}
            <Button
              label="Log an amount"
              icon="add"
              fullWidth={false}
              onPress={onMeasure ?? onClose}
            />
            {!done && (
              <Button
                label="All of it"
                variant="secondary"
                size="sm"
                fullWidth={false}
                onPress={() => tick(fillDate)}
              />
            )}
          </View>
        ) : target > 1 ? (
          <View style={styles.stepper}>
            <IconButton
              icon="remove"
              tone="soft"
              onPress={() => void decrement(live.id, date)}
              accessibilityLabel={`Take one off ${title}`}
            />
            <Text variant="heading" style={styles.count}>
              {spanned ? count : `${count}/${target}`}
            </Text>
            <IconButton
              icon="add"
              tone="soft"
              onPress={() => tick(increment)}
              accessibilityLabel={`Add one to ${title}`}
            />
            {!done && !spanned && (
              <Button
                label={`All ${target}`}
                variant="secondary"
                size="sm"
                fullWidth={false}
                onPress={() => tick(fillDate)}
              />
            )}
          </View>
        ) : dayDone ? (
          <Button
            label="Take it off"
            variant="secondary"
            icon="remove"
            onPress={() => void decrement(live.id, date)}
          />
        ) : spanned && done ? null : (
          // Met on other days of its span already: nothing more is owed here.
          <Button label="Mark done" icon="checkmark" onPress={() => tick(fillDate)} />
        )}

        <View style={styles.row}>
          <View style={styles.flex}>
            <Button
              label={skip ? 'Change skip' : 'Skip…'}
              variant="ghost"
              size="md"
              onPress={onSkip}
            />
          </View>
          {(count > 0 || skip) && (
            <View style={styles.flex}>
              <Button
                label="Clear the day"
                variant="ghost"
                size="md"
                onPress={() => void clearDate(live.id, date)}
              />
            </View>
          )}
        </View>
        <HabitNoteField habit={live} date={date} />
      </View>
    </SheetOrModal>
  );
}

/** A day of a habit being broken: its slips, and a way to add or take one off. */
function QuitDay({
  habit,
  date,
  onClose,
}: {
  habit: Habit;
  date: ISODateString;
  onClose: () => void;
}) {
  const logSlip = useHabitsStore((s) => s.logSlip);
  const removeSlip = useHabitsStore((s) => s.removeSlip);
  const n = slipsOn(habit, date);
  const allowance = habit.allowance ?? 0;
  const title = date === todayISO() ? 'Today' : formatLongDate(new Date(`${date}T00:00:00`));
  const status =
    n === 0
      ? 'No slip recorded.'
      : `${slipsWord(n)} recorded${
          allowance > 0
            ? n > allowance
              ? ` — over the ${allowance} allowed.`
              : ` — within the ${allowance} allowed.`
            : '.'
        }`;
  return (
    <SheetOrModal visible onClose={onClose} title={habit.name}>
      <View style={styles.body}>
        <Text variant="heading">{title}</Text>
        <Text variant="body" color="textMuted">
          {status}
        </Text>
        <View style={styles.stepper}>
          <IconButton
            icon="remove"
            tone="soft"
            onPress={() => void removeSlip(habit.id, date)}
            disabled={n === 0}
            accessibilityLabel={`Take a slip off ${title}`}
          />
          <Text variant="heading" style={styles.count}>
            {n}
          </Text>
          <IconButton
            icon="add"
            tone="soft"
            onPress={() => void logSlip(habit.id, date)}
            accessibilityLabel={`Record a slip on ${title}`}
          />
        </View>
        <HabitNoteField habit={habit} date={date} />
      </View>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  // Sheets pad their own content, as the skip sheet does.
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  count: { minWidth: 56, textAlign: 'center' },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
