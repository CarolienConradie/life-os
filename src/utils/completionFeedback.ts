import { AccessibilityInfo } from 'react-native';

import { useSettingsStore } from '@/store/settingsStore';

import { haptic } from './haptics';
import { playCue } from './sound';

export type FeedbackEvent =
  | 'taskComplete'
  | 'habitLogged'
  | 'routineStepDone'
  | 'routineFinished'
  | 'streakMilestone'
  | 'morningComplete'
  | 'eveningComplete'
  /** Any of the three state check-ins — morning, midday, evening. One event so
   *  the three prompts cannot end up feeling different from each other. */
  | 'checkInComplete'
  | 'skipped'
  /** A timed routine step's time is up — a nudge, not a verdict. */
  | 'stepTimeUp';

/**
 * Completion feedback (haptic + sound), callable from anywhere.
 *
 * This used to live only in the `useCompletionFeedback` hook, so every screen
 * had to remember to fire it — and most didn't. Ticking a task off the Tasks
 * tab, a habit off the Habits tab, or a step in the routine player was silent,
 * while the same action on Today made a sound. Firing from the stores instead
 * means every surface gets it by construction, including ones not written yet.
 *
 * Reads preferences imperatively from the settings store, so it works outside
 * React. Never throws: feedback must not be able to break a mutation.
 */
export async function fireCompletionFeedback(event: FeedbackEvent): Promise<void> {
  try {
    const { hapticsEnabled, feedback } = useSettingsStore.getState();

    if (hapticsEnabled) {
      switch (event) {
        case 'routineFinished':
        case 'streakMilestone':
        case 'stepTimeUp':
          haptic.medium();
          break;
        // Skipping is a deliberate choice, not an achievement — acknowledge it
        // with a light tap rather than the success pattern, so the hand can
        // tell "done" from "set aside" without looking.
        case 'skipped':
          haptic.light();
          break;
        default:
          haptic.success();
      }
    }

    if (!feedback.sounds) return;
    // `playCue` picks the platform (synthesised on web, rendered assets on
    // native) and drops a cue that would overlap one already sounding. This
    // used to be a web-only branch, so the Sounds setting did nothing at all
    // on a phone.
    switch (event) {
      case 'taskComplete':
      case 'habitLogged':
      case 'routineStepDone':
        playCue('success');
        break;
      case 'routineFinished':
        playCue('celebrate');
        break;
      case 'streakMilestone':
      case 'stepTimeUp':
        playCue('notify');
        break;
      case 'morningComplete':
      case 'eveningComplete':
      case 'checkInComplete':
        playCue('tap');
        break;
      case 'skipped':
        playCue('release');
        break;
    }
  } catch {
    /* feedback is decoration — never let it surface as a failed action */
  }
}

/** Whether celebration animations should play, honouring reduce-motion (which
 *  the e-ink preview implies). */
export async function celebrationPrefs(): Promise<{ shouldAnimate: boolean; intensity: string }> {
  const { feedback, einkPreview } = useSettingsStore.getState();
  const reduceMotion = await AccessibilityInfo.isReduceMotionEnabled?.().catch(() => false);
  return {
    shouldAnimate: feedback.animations && !reduceMotion && !einkPreview,
    intensity: feedback.celebrationIntensity,
  };
}
