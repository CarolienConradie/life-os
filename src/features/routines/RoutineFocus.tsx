import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef } from 'react';
import { Animated, Modal, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { Pressable } from '@/components/Pressable';
import { ProgressRing } from '@/components/ProgressRing';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useFocusReturn } from '@/hooks/useFocusReturn';
import { useNow } from '@/hooks/useNow';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/hooks/useTheme';
import { useWakeLock } from '@/hooks/useWakeLock';
import { useSettingsStore } from '@/store/settingsStore';
import type { Routine } from '@/types';
import {
  formatClock,
  formatClockMs,
  requiredStepsFor,
  routineClock,
  type RoutineDayState,
  stepLabel,
} from '@/utils';
import { USE_NATIVE_DRIVER } from '@/utils/animation';
import { finishLine, runFinish } from '@/utils/routineFinish';

import { type FocusAction, focusKeyAction } from './focusKeys';
import { StepExtras } from './StepExtras';
import { useStepSpeech } from './useStepSpeech';

const DONE_ID = 'routine-focus-done';

const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

interface RoutineFocusProps {
  visible: boolean;
  routine: Routine;
  day: RoutineDayState;
  accent: string;
  paused: boolean;
  onDone: () => void;
  onSkip: () => void;
  /** Shown above the controls: the rough-day offer, when there is one. */
  notice?: React.ReactNode;
  onTogglePause: () => void;
  onMore: () => void;
  onClose: () => void;
}

/**
 * The player as a half-awake person needs it at 6am: one step, how long is
 * left, what comes next and when it all ends: nothing else on the screen,
 * the screen kept on, and the controls big and at the bottom, where a thumb
 * already is.
 *
 * A layer over the player rather than a screen of its own, so the player
 * underneath keeps its clock running: its chime and auto-advance work the
 * same in focus. Everything the player has besides (Edit, Lite, Plan B, Stop
 * here) is one tap away, through ✕.
 *
 * On a keyboard: Space or Enter done, S skip, P pause, + a minute, Esc leaves.
 */
export function RoutineFocus({
  visible,
  routine,
  day,
  accent,
  paused,
  onDone,
  onSkip,
  notice,
  onTogglePause,
  onMore,
  onClose,
}: RoutineFocusProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const now = useNow(1000, visible);
  const wake = useWakeLock(visible);
  const clock = visible ? routineClock(routine, now) : null;
  const finished = day.status === 'done';
  // Each step said aloud, where this device has it on.
  useStepSpeech(visible && !finished, clock?.step, clock);
  const finish = finished ? runFinish(routine) : null;

  const focusReturn = useFocusReturn(visible);
  useEffect(() => {
    if (!visible) return;
    return () => focusReturn.restore();
  }, [visible, focusReturn]);

  // Opened with the keyboard on Done, so Space and Enter press it straight
  // away and keep pressing it step after step. Left to itself, the browser put
  // the keyboard on the first button, Leave, and the first Space closed focus.
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const id = setTimeout(() => {
      const done = document.querySelector<HTMLElement>(`[data-testid="${DONE_ID}"]`);
      done?.focus();
    }, 50);
    return () => clearTimeout(id);
  }, [visible, finished]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handlers: Record<FocusAction, () => void> = {
      done: finished ? onClose : onDone,
      skip: onSkip,
      pause: onTogglePause,
      more: onMore,
      leave: onClose,
    };
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      const onControl =
        !!target && (target.tagName === 'BUTTON' || target.getAttribute('role') === 'button');
      const action = focusKeyAction({
        key: e.key,
        metaKey: e.metaKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        inField,
        onControl,
      });
      if (!action || (finished && action !== 'done' && action !== 'leave')) return;
      e.preventDefault();
      handlers[action]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, finished, onDone, onSkip, onTogglePause, onMore, onClose]);

  const step = clock?.step;
  // The steps today asks for: "Step 3 of 5" counts those, and "Then" is the
  // next of them, an optional step or one on other days is never next.
  const required = requiredStepsFor(routine);
  const index = step ? required.findIndex((s) => s.id === step.id) : -1;
  const handled = new Set([...routine.completedStepIds, ...(routine.skippedStepIds ?? [])]);
  const next = step ? required.slice(index + 1).find((s) => !handled.has(s.id)) : undefined;
  const ring = Math.min(260, width - spacing['5xl'] * 2, height * 0.32);
  const remaining = clock?.remainingMs ?? null;
  const over = remaining !== null && remaining < 0;
  const showCount = !!clock && !clock.left;

  return (
    <Modal
      visible={visible}
      onRequestClose={onClose}
      animationType={reduced ? 'none' : 'fade'}
      presentationStyle="fullScreen"
      aria-label={routine.name}
    >
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]}>
        <View style={styles.top}>
          <IconButton icon="contract-outline" onPress={onClose} accessibilityLabel="Leave focus" />
          <View style={styles.topText}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {routine.name}
            </Text>
            <Text variant="caption" color="textMuted">
              {finished ? 'Done' : step ? `Step ${index + 1} of ${required.length}` : ''}
            </Text>
          </View>
          <View style={styles.topSpacer} />
        </View>
        {wake === 'unavailable' && (
          <Text variant="caption" color="textMuted" center style={styles.wake}>
            The screen may dim. Keeping it awake isn’t possible here.
          </Text>
        )}

        <View style={styles.middle}>
          {finished ? (
            <>
              <FinishMark color={theme.colors.success} />
              <Text variant="title" center>
                Routine complete
              </Text>
              <Text variant="body" color="textMuted" center>
                {finish
                  ? finishLine(finish)
                  : day.skipped > 0
                    ? `Done. ${day.completed} ${day.completed === 1 ? 'step' : 'steps'}, ${day.skipped} set aside.`
                    : 'Every step done.'}
              </Text>
            </>
          ) : step ? (
            <>
              <ProgressRing
                progress={
                  showCount && clock!.plannedMs
                    ? Math.min(1, clock!.elapsedMs / clock!.plannedMs)
                    : 0
                }
                size={ring}
                strokeWidth={12}
                color={over || paused ? theme.colors.textFaint : accent}
                label={
                  !showCount
                    ? '–'
                    : remaining === null
                      ? formatClockMs(clock!.elapsedMs)
                      : over
                        ? `+${formatClockMs(remaining)}`
                        : formatClockMs(remaining)
                }
                labelSize={Math.round(ring / 5)}
                caption={
                  !showCount
                    ? undefined
                    : paused
                      ? 'paused'
                      : remaining === null
                        ? 'on this step'
                        : over
                          ? 'over'
                          : 'left'
                }
                duration={reduced ? 0 : 400}
              />
              <Text variant="title" center numberOfLines={3} style={styles.stepTitle}>
                {stepLabel(step)}
              </Text>
              <StepExtras step={step} center />
              <Text variant="body" color="textMuted" center>
                {next ? `Then: ${stepLabel(next)}` : 'Last step'}
                {clock
                  ? ` · ends ${clock.untimed > 0 ? 'no sooner than ' : ''}${formatClock(hhmm(clock.endsAt))}`
                  : ''}
              </Text>
            </>
          ) : null}
        </View>

        <View style={styles.bottom}>
          {!finished && notice}
          {finished ? (
            <Button
              label="Done"
              icon="checkmark"
              size="lg"
              onPress={onClose}
              style={styles.done}
              testID={DONE_ID}
            />
          ) : (
            <>
              <Button
                label="Done"
                icon="checkmark"
                size="lg"
                onPress={onDone}
                style={styles.done}
                accessibilityLabel={step ? `Done: ${step.title}` : 'Done'}
                testID={DONE_ID}
              />
              <View style={styles.row}>
                <BigControl icon="play-skip-forward-outline" label="Skip" onPress={onSkip} />
                {step?.durationMinutes ? (
                  <BigControl
                    icon="add"
                    label="1 min"
                    accessibilityLabel="One more minute"
                    onPress={onMore}
                  />
                ) : null}
                <BigControl
                  icon={paused ? 'play' : 'pause'}
                  label={paused ? 'Resume' : 'Pause'}
                  onPress={onTogglePause}
                />
              </View>
            </>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

/**
 * The finish check. It springs in, further with Celebrations on Full, and
 * stays still with reduced motion, animations off, Celebrations off or the
 * e-ink preview, as every celebration in the app should. The chime and the
 * haptic are the store's, under the Sounds and Haptics settings.
 */
function FinishMark({ color }: { color: string }) {
  const reduced = useReducedMotion();
  const animate = useSettingsStore(
    (s) => s.feedback.animations && s.feedback.celebrationIntensity !== 'off' && !s.einkPreview,
  );
  const full = useSettingsStore((s) => s.feedback.celebrationIntensity === 'full');
  const still = reduced || !animate;
  const scale = useRef(new Animated.Value(still ? 1 : 0.4)).current;
  useEffect(() => {
    if (still) return;
    Animated.spring(scale, {
      toValue: 1,
      friction: full ? 3 : 6,
      tension: 80,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [scale, still, full]);
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons name="checkmark-circle" size={72} color={color} />
    </Animated.View>
  );
}

function BigControl({
  icon,
  label,
  onPress,
  accessibilityLabel,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [
        styles.big,
        { borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
        pressed && { opacity: theme.interaction.pressedOpacity },
      ]}
    >
      <Ionicons name={icon} size={22} color={theme.colors.text} />
      <Text variant="bodyStrong">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: spacing.xl },
  top: { flexDirection: 'row', alignItems: 'center', paddingTop: spacing.sm, gap: spacing.md },
  topText: { flex: 1, alignItems: 'center' },
  topSpacer: { width: 40 },
  wake: { marginTop: spacing.xs },
  middle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  stepTitle: { marginTop: spacing.sm },
  bottom: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  done: { minHeight: 64 },
  row: { flexDirection: 'row', gap: spacing.md },
  big: {
    flex: 1,
    minHeight: 64,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['2xs'],
  },
});
