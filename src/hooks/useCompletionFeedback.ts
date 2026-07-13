import { useCallback } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { useSettingsStore } from '@/store/settingsStore';
import { haptic } from '@/utils';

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

      if (feedback.sounds && Platform.OS !== 'web') {
        // Sound playback would use expo-av here when the dependency is added.
        // For now, haptics provide the primary feedback.
      }

      const shouldAnimate = feedback.animations && !reduceMotion;
      const intensity = feedback.celebrationIntensity;

      return { shouldAnimate, intensity };
    },
    [hapticsEnabled, feedback],
  );

  return { fire };
}
