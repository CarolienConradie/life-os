import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Pressable } from '@/components/Pressable';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { useHabitsStore } from '@/store/habitsStore';
import type { Habit } from '@/types';
import {
  canTime,
  formatDate,
  formatElapsed,
  isTiming,
  looksForgotten,
  timerDay,
  timerElapsedMs,
  timerMinutes,
  todayISO,
} from '@/utils';

/** The time on a running timer, re-read every second while it runs. */
function useElapsed(habit: Habit): number {
  const [now, setNow] = useState(() => Date.now());
  const running = isTiming(habit);
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  return timerElapsedMs(habit, new Date(now));
}

/**
 * Start and stop a timer on a habit measured in minutes; nothing for any other.
 *
 * `chip` sits in a card's metadata row; `button` is the detail screen's. The
 * display ticks, but nothing is counted while it does — the minutes come from
 * the start time when it stops (`habitTimer.ts`). A stop long enough to look
 * like a timer left running asks for the minutes instead of logging them, and
 * under half a minute logs nothing.
 */
export function HabitTimer({ habit, variant }: { habit: Habit; variant: 'chip' | 'button' }) {
  const theme = useTheme();
  const startTimer = useHabitsStore((s) => s.startTimer);
  const stopTimer = useHabitsStore((s) => s.stopTimer);
  const discardTimer = useHabitsStore((s) => s.discardTimer);
  const elapsed = useElapsed(habit);
  const [confirming, setConfirming] = useState<number | null>(null);

  if (!canTime(habit)) return null;
  const running = isTiming(habit);

  const stop = () => {
    const minutes = timerMinutes(timerElapsedMs(habit));
    if (minutes > 0 && looksForgotten(habit, minutes)) setConfirming(minutes);
    else void stopTimer(habit.id);
  };

  const sheet = (
    <TimerStopSheet
      habit={habit}
      minutes={confirming}
      onClose={() => setConfirming(null)}
      onLog={(m) => void stopTimer(habit.id, m)}
      onDiscard={() => void discardTimer(habit.id)}
    />
  );

  if (variant === 'button') {
    return (
      <View style={styles.buttons}>
        {running ? (
          <>
            <Button
              label={`Stop · ${formatElapsed(elapsed)}`}
              icon="stop"
              size="md"
              fullWidth={false}
              onPress={stop}
              accessibilityLabel={`Stop the timer at ${formatElapsed(elapsed)} and log it`}
            />
            <Button
              label="Discard"
              variant="ghost"
              size="md"
              fullWidth={false}
              onPress={() => void discardTimer(habit.id)}
            />
          </>
        ) : (
          <Button
            label="Start a timer"
            icon="play"
            variant="secondary"
            size="md"
            fullWidth={false}
            onPress={() => void startTimer(habit.id)}
          />
        )}
        {sheet}
      </View>
    );
  }

  return (
    <>
      <Pressable
        onPress={running ? stop : () => void startTimer(habit.id)}
        hitSlop={theme.interaction.hitSlop}
        accessibilityRole="button"
        accessibilityLabel={
          running
            ? `Stop the timer for ${habit.name} at ${formatElapsed(elapsed)}`
            : `Start a timer for ${habit.name}`
        }
        style={[
          styles.chip,
          running
            ? { backgroundColor: theme.colors.accentSoft }
            : { borderColor: theme.colors.border, borderWidth: StyleSheet.hairlineWidth },
        ]}
      >
        <Ionicons
          name={running ? 'stop' : 'play'}
          size={11}
          color={running ? theme.colors.accentDeep : theme.colors.textMuted}
        />
        <Text
          variant="caption"
          color={running ? 'accentDeep' : 'textMuted'}
          style={styles.chipText}
          numberOfLines={1}
        >
          {running ? formatElapsed(elapsed) : 'Start'}
        </Text>
      </Pressable>
      {sheet}
    </>
  );
}

/** For a timer that ran long enough to have been forgotten: the minutes to
 *  log, corrected if need be, or nothing at all. */
function TimerStopSheet({
  habit,
  minutes,
  onClose,
  onLog,
  onDiscard,
}: {
  habit: Habit;
  minutes: number | null;
  onClose: () => void;
  onLog: (minutes: number) => void;
  onDiscard: () => void;
}) {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (minutes !== null) setTyped(String(minutes));
  }, [minutes]);
  if (minutes === null) return null;
  const day = timerDay(habit);
  const dayWord = day === todayISO() ? 'today' : day ? formatDate(day) : 'today';
  const value = Math.round(Number(typed.replace(',', '.')));
  const valid = Number.isFinite(value) && value > 0;
  const ran =
    minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;

  return (
    <SheetOrModal
      visible
      onClose={onClose}
      title="Stop the timer"
      footer={
        <Button
          label={valid ? `Log ${value} min` : 'Log'}
          disabled={!valid}
          onPress={() => {
            onLog(value);
            onClose();
          }}
        />
      }
    >
      <View style={styles.body}>
        <Text variant="body" color="textSecondary">
          {`It ran for ${ran}, longer than a session usually lasts. How many minutes should go to ${dayWord}?`}
        </Text>
        <Input
          value={typed}
          onChangeText={setTyped}
          keyboardType="number-pad"
          placeholder="Minutes"
          accessibilityLabel="Minutes to log"
        />
        <Button
          label="Discard it"
          variant="ghost"
          size="md"
          onPress={() => {
            onDiscard();
            onClose();
          }}
        />
      </View>
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2xs'],
    paddingHorizontal: spacing.sm,
    // With the theme's 8pt hitSlop, a 44pt target.
    minHeight: 28,
    borderRadius: radius.full,
  },
  // A ticking number must not make the row jitter as its digits change width.
  chipText: { fontVariant: ['tabular-nums'] },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.md },
});
