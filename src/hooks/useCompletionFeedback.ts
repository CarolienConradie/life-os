import { useCallback } from 'react';

import type { FeedbackEvent } from '@/utils/completionFeedback';
import { celebrationPrefs, fireCompletionFeedback } from '@/utils/completionFeedback';

/**
 * React-facing wrapper over `fireCompletionFeedback`.
 *
 * It used to carry its own copy of the haptic/sound switch, which drifted from
 * the store-level one — a skip could be silent on one surface and chime on
 * another purely by which entry point a screen happened to use. Delegating
 * keeps a single definition of what each event sounds and feels like.
 */
export function useCompletionFeedback() {
  const fire = useCallback(async (event: FeedbackEvent) => {
    await fireCompletionFeedback(event);
    return celebrationPrefs();
  }, []);

  return { fire };
}
