import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

/**
 * Native counterpart to `webAudio`.
 *
 * The sound language was designed once, in `webAudio`, as procedurally
 * generated tones — and then only ever played on the web, because generating
 * tones needs the Web Audio API. On a phone the "Sounds" setting was a switch
 * that did nothing.
 *
 * The assets in `assets/sounds` are those exact tones rendered offline: same
 * frequencies, same durations, same exponential decay envelope. So the two
 * platforms sound identical rather than merely similar, and the sound design
 * lives in one place conceptually even though it ships in two forms.
 *
 * WAV at 22 kHz rather than a compressed format: the highest tone is 1320 Hz,
 * so the extra bandwidth buys nothing, and an uncompressed file has no decode
 * step. For feedback that has to land on the same beat as the tap, latency
 * matters more than the ~40 KB saved.
 */

// Players are created once and reused. Constructing one per tap adds latency
// and leaks native resources.
/* eslint-disable @typescript-eslint/no-require-imports --
   `require` is how Metro resolves a static asset into a module reference it can
   bundle; an ESM import of a .wav does not give the bundler what it needs. */
const SOURCES = {
  success: require('../../assets/sounds/success.wav'),
  tap: require('../../assets/sounds/tap.wav'),
  release: require('../../assets/sounds/release.wav'),
  notify: require('../../assets/sounds/notify.wav'),
  celebrate: require('../../assets/sounds/celebrate.wav'),
} as const;

export type NativeCue = keyof typeof SOURCES;

type Player = ReturnType<typeof createAudioPlayer>;

const players = new Map<NativeCue, Player>();
let audioModeReady = false;

function ensureAudioMode() {
  if (audioModeReady) return;
  audioModeReady = true;
  // Feedback sounds must never interrupt music or a podcast, and must stay
  // silent when the phone is on silent — they are decoration, not content.
  void setAudioModeAsync({
    playsInSilentMode: false,
    shouldRouteThroughEarpiece: false,
    interruptionMode: 'mixWithOthers',
  }).catch(() => {});
}

function playerFor(cue: NativeCue): Player | null {
  try {
    ensureAudioMode();
    let p = players.get(cue);
    if (!p) {
      p = createAudioPlayer(SOURCES[cue]);
      players.set(cue, p);
    }
    return p;
  } catch {
    return null;
  }
}

function play(cue: NativeCue) {
  const p = playerFor(cue);
  if (!p) return;
  try {
    // Rewind first: a player already at the end of its clip plays nothing.
    p.seekTo(0);
    p.play();
  } catch {
    /* feedback is decoration — never let it surface as a failed action */
  }
}

export const nativeAudio = {
  success: () => play('success'),
  tap: () => play('tap'),
  release: () => play('release'),
  notify: () => play('notify'),
  celebrate: () => play('celebrate'),
};
