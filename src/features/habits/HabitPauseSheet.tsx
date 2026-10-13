import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { DatePicker } from '@/components/DatePicker';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import type { HabitPauseReason } from '@/types';
import { addDays, formatDate, todayISO } from '@/utils';

type Length = 'week' | 'fortnight' | 'date' | 'open';

const LENGTHS: [Length, string][] = [
  ['week', 'A week'],
  ['fortnight', 'Two weeks'],
  ['date', 'Until a date'],
  ['open', 'Until I resume'],
];

const REASONS: [HabitPauseReason, string][] = [
  ['holiday', 'Holiday'],
  ['ill', 'Ill'],
  ['break', 'A break'],
  ['other', 'Other'],
];

/**
 * Pausing one habit, or all of them, for a stretch.
 *
 * Starting today or tomorrow — or a day ahead, for a holiday planned — and
 * running a week, two, to a date, or until resumed. A paused habit is not
 * due: off the day's list, out of every count and rate, invisible to the
 * streak, not reminded. That is the difference from "go easy on me", which
 * keeps habits due and only forgives the streak.
 */
export function HabitPauseSheet({
  visible,
  title,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  /** "Pause Walk", "Pause all habits". */
  title: string;
  onClose: () => void;
  onConfirm: (from: string, until: string | null, reason?: HabitPauseReason) => void;
}) {
  const today = todayISO();
  const [from, setFrom] = useState<string>(today);
  const [length, setLength] = useState<Length>('week');
  const [untilDate, setUntilDate] = useState<string | undefined>(undefined);
  const [reason, setReason] = useState<HabitPauseReason | undefined>(undefined);

  useEffect(() => {
    if (!visible) return;
    setFrom(todayISO());
    setLength('week');
    setUntilDate(undefined);
    setReason(undefined);
  }, [visible]);

  const until =
    length === 'week'
      ? addDays(from, 6)
      : length === 'fortnight'
        ? addDays(from, 13)
        : length === 'date'
          ? (untilDate ?? null)
          : null;
  const valid = length !== 'date' || (!!untilDate && untilDate >= from);
  const summary = `From ${from === today ? 'today' : formatDate(from)}${
    until ? ` to ${formatDate(until)}` : ' until you resume'
  }.`;

  return (
    <SheetOrModal
      visible={visible}
      onClose={onClose}
      title={title}
      scroll
      footer={
        <Button
          label="Pause"
          icon="pause"
          disabled={!valid}
          onPress={() => {
            onConfirm(from, until, reason);
            onClose();
          }}
        />
      }
    >
      <View style={styles.body}>
        <Text variant="caption" color="textMuted">
          Off the list and out of every count until then — the streak waits, and no reminders.
        </Text>

        <Text variant="label" color="textMuted">
          Starting
        </Text>
        <View style={styles.chips}>
          <Chip label="Today" selected={from === today} onPress={() => setFrom(today)} />
          <Chip
            label="Tomorrow"
            selected={from === addDays(today, 1)}
            onPress={() => setFrom(addDays(today, 1))}
          />
        </View>
        <DatePicker
          value={from}
          onChange={(v) => v && v >= today && setFrom(v)}
          label="Or a later day"
        />

        <Text variant="label" color="textMuted">
          For
        </Text>
        <View style={styles.chips}>
          {LENGTHS.map(([id, label]) => (
            <Chip key={id} label={label} selected={length === id} onPress={() => setLength(id)} />
          ))}
        </View>
        {length === 'date' && (
          <DatePicker value={untilDate} onChange={setUntilDate} label="Last day paused" />
        )}

        <Text variant="label" color="textMuted">
          Why? (optional)
        </Text>
        <View style={styles.chips}>
          {REASONS.map(([id, label]) => (
            <Chip
              key={id}
              label={label}
              selected={reason === id}
              onPress={() => setReason(reason === id ? undefined : id)}
            />
          ))}
        </View>

        <Text variant="body" color={valid ? 'textSecondary' : 'textMuted'}>
          {valid ? summary : 'Pick a last day on or after the first.'}
        </Text>
      </View>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  // Sheets pad their own content, as the skip sheet does.
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
