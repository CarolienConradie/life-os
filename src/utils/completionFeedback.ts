import { AccessibilityInfo, Platform } from 'react-native';

import { useSettingsStore } from '@/store/settingsStore';

import { haptic } from './haptics';
import { webAudio } from './webAudio';

export type FeedbackEvent =
  | 'taskComplete'
  | 'habitLogged'
  | 'routineStepDone'
  | 'routineFinished'
  | 'streakMilestone'
  | 'morningComplete'
  | 'eveningComplete'
  | 'skipped';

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
    // Web Audio API for the PWA; native would need expo-av, so it stays silent
    // there rather than pretending.
    if (Platform.OS !== 'web') return;
    switch (event) {
      case 'taskComplete':
      case 'habitLogged':
      case 'routineStepDone':
        webAudio.success();
        break;
      case 'routineFinished':
        webAudio.celebrate();
        break;
      case 'streakMilestone':
        webAudio.notify();
        break;
      case 'morningComplete':
      case 'eveningComplete':
        webAudio.tap();
        break;
      case 'skipped':
        webAudio.release();
        break;
    }
  } catch {
    /* feedback is decoration — never let it surface as a failed action */
  }
}

/** Whether celebration animations should play, honouring reduce-motion. */
export async function celebrationPrefs(): Promise<{ shouldAnimate: boolean; intensity: string }> {
  const { feedback } = useSettingsStore.getState();
  const reduceMotion = await AccessibilityInfo.isReduceMotionEnabled?.().catch(() => false);
  return {
    shouldAnimate: feedback.animations && !reduceMotion,
    intensity: feedback.celebrationIntensity,
  };
}
