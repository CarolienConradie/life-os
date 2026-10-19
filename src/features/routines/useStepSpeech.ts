import { useEffect, useRef } from 'react';

import { useSettingsStore } from '@/store/settingsStore';
import type { RoutineStep } from '@/types';
import type { RunClock } from '@/utils';

import {
  crossedFiveMinutes,
  speakOnce,
  speechAvailable,
  stepAnnouncement,
  stopSpeaking,
} from './stepSpeech';

/**
 * Speaks in focus mode, when this device has it switched on: each step's name
 * and length as it comes up — the first one too, as focus opens — and "Five
 * minutes left" once per step when the countdown passes five minutes live.
 * Not while paused, and not for a run left long ago. Stops when focus closes.
 */
export function useStepSpeech(
  visible: boolean,
  step: RoutineStep | undefined,
  clock: RunClock | null,
) {
  const { steps: speakSteps, fiveMinutes } = useSettingsStore((s) => s.routineSpeech);
  const on = visible && speakSteps && speechAvailable();
  const spoken = useRef<string | null>(null);
  const warned = useRef<string | null>(null);
  const last = useRef<{ stepId: string; remaining: number } | null>(null);

  useEffect(() => {
    if (!on || !step) {
      if (!visible) spoken.current = null;
      return;
    }
    if (spoken.current === step.id) return;
    spoken.current = step.id;
    speakOnce(step.id, stepAnnouncement(step));
  }, [on, visible, step]);

  const remaining = clock?.remainingMs ?? null;
  const live = !!clock && !clock.paused && !clock.left;
  useEffect(() => {
    if (!on || !fiveMinutes || !step || !live || remaining === null) {
      last.current = null;
      return;
    }
    const before = last.current?.stepId === step.id ? last.current.remaining : null;
    last.current = { stepId: step.id, remaining };
    if (warned.current !== step.id && crossedFiveMinutes(before, remaining)) {
      warned.current = step.id;
      speakOnce(`${step.id}:five`, 'Five minutes left');
    }
  }, [on, fiveMinutes, step, live, remaining]);

  useEffect(() => {
    if (!visible) stopSpeaking();
  }, [visible]);
}
