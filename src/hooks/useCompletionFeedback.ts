import { useCallback } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { useSettingsStore } from '@/store/settingsStore';
import { haptic } from '@/utils';
import { webAudio } from '@/utils/webAudio';

type FeedbackEvent =
  | 'taskComplete'
  | 'habitLogged'
  | 'routineStepDone'
  | 'routineFinished'
  | 'streakMilestone'
  | 'morningComplete'
  | 'eveningComplete';

export function useCompletionFeedback() {
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const feedback = useSettingsStore((s) => s.feedback);

  const fire = useCallback(
    async (event: FeedbackEvent) => {
      const reduceMotion = await AccessibilityInfo.isReduceMotionEnabled?.().catch(() => false);

      if (hapticsEnabled) {
        switch (event) {
          case 'taskComplete':
          case 'habitLogged':
          case 'routineStepDone':
          case 'morningComplete':
          case 'eveningComplete':
            haptic.success();
            break;
          case 'routineFinished':
          case 'streakMilestone':
            haptic.medium();
            break;
        }
      }

      if (feedback.sounds) {
        // Web Audio API for PWA; falls back silently on native where expo-av
        // would be needed for full sound file playback.
        if (Platform.OS === 'web') {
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
          }
        }
      }

      const shouldAnimate = feedback.animations && !reduceMotion;
      const intensity = feedback.celebrationIntensity;

      return { shouldAnimate, intensity };
    },
    [hapticsEnabled, feedback],
  );

  return { fire };
}
