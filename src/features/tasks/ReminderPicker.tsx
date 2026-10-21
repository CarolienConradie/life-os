import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { Text } from '@/components/Text';
import { TimePicker } from '@/components/TimePicker';
import { spacing } from '@/constants/theme';
import type { TaskReminder } from '@/types';
import { formatClock, isDayPart, reminderClock, reminderWords } from '@/utils';

interface ReminderPickerProps {
  /** The standing reminders chosen — no snoozes. */
  value: TaskReminder[];
  onChange: (reminders: TaskReminder[]) => void;
  /** The task's time: a lead time needs one; a part of the day's is its start. */
  dueTime?: string;
  /** Whether it has a day to be reminded on. */
  hasDay: boolean;
}

const LEADS = [0, 5, 15, 30, 60];
const DAY_BEFORE_DEFAULT = '18:00';

/** The longest lead first, down to at the time, then the day before. One
 *  order, so an edit that changes nothing reads as nothing changed. */
export function orderedReminders(reminders: TaskReminder[]): TaskReminder[] {
  const rank = (r: TaskReminder) =>
    r.kind === 'dayBefore' ? -1 : r.kind === 'before' ? r.minutes : Number.MAX_SAFE_INTEGER;
  return [...reminders].sort((a, b) => rank(b) - rank(a));
}

/**
 * A task's reminders, in the form (migration 0068): at the time, or some
 * minutes before it — any of them — and the day before at a time of your
 * choosing. A part of the day reminds at its start. It was one switch, "at the
 * time", and only for an exact time.
 */
export function ReminderPicker({ value, onChange, dueTime, hasDay }: ReminderPickerProps) {
  if (!hasDay) {
    return (
      <Text variant="caption" color="textMuted">
        Give it a date to be reminded.
      </Text>
    );
  }
  const lead = (minutes: number) => value.some((r) => r.kind === 'before' && r.minutes === minutes);
  const dayBefore = value.find(
    (r): r is Extract<TaskReminder, { kind: 'dayBefore' }> => r.kind === 'dayBefore',
  );
  const set = (next: TaskReminder[]) => onChange(orderedReminders(next));
  const toggleLead = (minutes: number) =>
    set(
      lead(minutes)
        ? value.filter((r) => !(r.kind === 'before' && r.minutes === minutes))
        : [...value, { kind: 'before', minutes }],
    );

  return (
    <View style={styles.wrap}>
      {dueTime ? (
        <View style={styles.chips}>
          {LEADS.map((m) => (
            <Chip
              key={m}
              label={m === 0 ? 'At the time' : reminderWords({ kind: 'before', minutes: m })}
              selected={lead(m)}
              onPress={() => toggleLead(m)}
            />
          ))}
        </View>
      ) : (
        <Text variant="caption" color="textMuted">
          Give it a time — or a part of the day — to be reminded on the day.
        </Text>
      )}
      {isDayPart(dueTime) && (
        <Text variant="caption" color="textMuted">
          A part of the day reminds at its start: {formatClock(reminderClock(dueTime))}.
        </Text>
      )}
      <View style={styles.chips}>
        <Chip
          label={dayBefore ? `The day before at ${formatClock(dayBefore.at)}` : 'The day before'}
          icon="moon-outline"
          selected={!!dayBefore}
          onPress={() =>
            set(
              dayBefore
                ? value.filter((r) => r.kind !== 'dayBefore')
                : [...value, { kind: 'dayBefore', at: DAY_BEFORE_DEFAULT }],
            )
          }
        />
      </View>
      {dayBefore && (
        <TimePicker
          value={dayBefore.at}
          onChange={(at) =>
            at && set([...value.filter((r) => r.kind !== 'dayBefore'), { kind: 'dayBefore', at }])
          }
          label="The day before, at"
          allowClear={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
