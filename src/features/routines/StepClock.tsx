import React, { useEffect, useRef } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { ProgressBar } from '@/components/ProgressBar';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useNow } from '@/hooks/useNow';
import { useTheme } from '@/hooks/useTheme';
import type { Routine } from '@/types';
import {
  doneByPhrase,
  fireCompletionFeedback,
  formatClock,
  formatClockMs,
  minutesPastDoneBy,
  routineClock,
} from '@/utils';

/** How late a step's end can be noticed and still count as seen live. Past
 *  this — the screen was off, the app away — there is no chime and no tick. */
const LIVE_MS = 5_000;

const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** "About 4 minutes left" — read once, not every second. */
function spoken(ms: number): string {
  const minutes = Math.max(1, Math.round(Math.abs(ms) / 60_000));
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

interface StepClockProps {
  routine: Routine;
  accent: string;
  /** Tick the step whose time is up — only called when auto-advance is on. */
  onTimeUp?: (stepId: string) => void;
}

/**
 * The current step's countdown, and when the run will finish.
 *
 * Redraws once a second from `routineClock`, which reads only timestamps, so
 * the numbers are right after a reload or a locked phone. When a timed step's
 * time runs out while the player is on screen, a chime and a haptic (the
 * existing `notify` cue); with auto-advance on, the step is ticked. A step that
 * ran out while nobody was looking just shows its overrun: no chime late, and
 * no completion recorded that nobody saw.
 *
 * Over time reads "+2:10 over" in a quiet colour — a fact, not a warning.
 */
export function StepClock({ routine, accent, onTimeUp }: StepClockProps) {
  const theme = useTheme();
  const now = useNow(1000);
  const clock = routineClock(routine, now);
  const announced = useRef<string | null>(null);

  const key = clock && !clock.left ? `${clock.step.id}@${clock.stepBeganAt}` : null;
  const remaining = clock?.remainingMs ?? null;
  const paused = clock?.paused ?? false;
  useEffect(() => {
    if (!key || remaining === null || paused || remaining > 0) return;
    if (announced.current === key) return;
    announced.current = key;
    if (remaining < -LIVE_MS || AppState.currentState !== 'active') return;
    void fireCompletionFeedback('stepTimeUp');
    onTimeUp?.(key.split('@')[0]!);
  }, [key, remaining, paused, onTimeUp]);

  if (!clock) return null;
  // Against the routine's done-by, when it has one: by how much it lands past
  // it, or what is to spare. A fact about the clock, not a verdict.
  const past = minutesPastDoneBy(routine, clock.endsAt);
  const ends = (
    <Text variant="caption" color="textFaint">
      {`Ends ${clock.untimed > 0 ? 'no sooner than ' : ''}${formatClock(hhmm(clock.endsAt))}`}
      {doneByPhrase(routine, past)}
      {clock.essentialsEndsAt !== null
        ? ` · Essentials ${formatClock(hhmm(clock.essentialsEndsAt))}`
        : ''}
    </Text>
  );
  // Left for hours and come back to: when it ends from here is the useful part.
  if (clock.left) return <View style={styles.wrap}>{ends}</View>;
  const over = remaining !== null && remaining < 0;
  const main =
    remaining === null
      ? formatClockMs(clock.elapsedMs)
      : over
        ? `+${formatClockMs(remaining)}`
        : formatClockMs(remaining);
  const suffix = remaining === null ? 'on this step' : over ? 'over' : 'left';
  const label =
    remaining === null
      ? `${spoken(clock.elapsedMs)} on this step`
      : `About ${spoken(remaining)} ${over ? 'over' : 'left'}`;

  return (
    <View style={styles.wrap}>
      <View
        style={styles.countRow}
        accessible
        accessibilityLabel={`${label}${paused ? ', paused' : ''}`}
      >
        <Text variant="heading" color={over || paused ? 'textMuted' : 'text'} style={styles.count}>
          {main}
        </Text>
        <Text variant="caption" color="textMuted">
          {suffix}
          {paused ? ' · paused' : ''}
        </Text>
      </View>
      {clock.plannedMs !== null && (
        <ProgressBar
          progress={Math.min(1, clock.elapsedMs / clock.plannedMs)}
          color={over ? theme.colors.textFaint : accent}
          height={4}
        />
      )}
      {ends}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs, marginTop: spacing.xs },
  countRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing['xs+'] },
  count: { fontVariant: ['tabular-nums'] },
});
