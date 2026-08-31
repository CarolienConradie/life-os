import { Platform } from 'react-native';

import { webAudio } from './webAudio';

/**
 * The one place a sound gets played, on any platform.
 *
 * Two things live here that neither platform layer should own:
 *
 * 1. **Platform choice.** `webAudio` synthesises tones; `nativeAudio` plays the
 *    same tones rendered to files. Callers name a cue and get the right one.
 *
 * 2. **The overlap guard.** Every cue is a short sequence scheduled with
 *    offsets, so firing three in quick succession used to stack three sets of
 *    overlapping voices into a muddy chord — easy to trigger by ticking off a
 *    handful of tasks, which is exactly the moment the app should feel
 *    composed. Each cue now declares how long it lasts, and a cue that arrives
 *    while another is still sounding is dropped rather than layered.
 *
 * Dropping is deliberately preferred over queueing: a delayed ding no longer
 * belongs to the tap that caused it, and feedback that arrives late reads as
 * lag. Silence is the better failure mode.
 */

export type Cue = 'success' | 'tap' | 'release' | 'notify' | 'celebrate';

/**
 * How long the channel stays busy after each cue, in ms.
 *
 * For the short cues this is simply the end of the last tone. `success` is the
 * exception: it rings for about 800ms, but its tail is a long exponential decay
 * that is already near-silent for most of its length, and two of those
 * overlapping sound like one note ringing rather than mud. Holding the channel
 * for the full 800 would have swallowed the second, third and fourth tick of a
 * quick pass down a list — the moment the feedback is most wanted. So the guard
 * covers the cue's *body*, not its tail.
 */
const CUE_MS: Record<Cue, number> = {
  success: 320,
  tap: 60,
  release: 210,
  notify: 350,
  celebrate: 440,
};

let busyUntil = 0;

/** Test seam — lets a test start from a known state. */
export function resetSoundChannel() {
  busyUntil = 0;
}

/**
 * Play a cue, unless one is already sounding.
 *
 * Returns whether it actually played, which is what makes the guard testable;
 * callers are not expected to care.
 */
export function playCue(cue: Cue): boolean {
  const now = Date.now();
  if (now < busyUntil) return false;
  busyUntil = now + CUE_MS[cue];

  try {
    if (Platform.OS === 'web') {
      webAudio[cue]();
    } else {
      // Required lazily so the web bundle never pulls in expo-audio and its
      // native module — on web this branch is unreachable.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { nativeAudio } = require('./nativeAudio') as typeof import('./nativeAudio');
      nativeAudio[cue]();
    }
  } catch {
    /* feedback is decoration — never let it surface as a failed action */
  }
  return true;
}
