/**
 * Lightweight sound system for PWA using the Web Audio API.
 *
 * Generates simple tones procedurally — no sound files needed. Works on all
 * platforms that support the Web Audio API (iOS Safari, Chrome, etc.).
 * Falls back silently if AudioContext is unavailable.
 */

let ctx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (ctx) return ctx;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const Ctor = window.AudioContext || (window as any).webkitAudioContext;
    ctx = new Ctor();
  } catch {
    return null;
  }
  return ctx;
}

/**
 * Schedule work on a context that is guaranteed to be running.
 *
 * Browsers hand back a *suspended* context until a user gesture, and `resume()`
 * is async. Scheduling straight away — as this used to — puts the tone at a
 * `currentTime` that has already passed by the time the context wakes, so the
 * very first sound after a page load was always silently dropped. Deferring
 * until resume settles costs a frame and makes the first tick audible.
 */
function withContext(play: (c: AudioContext) => void) {
  const c = getContext();
  if (!c) return;
  if (c.state === 'suspended') {
    const resumed = c.resume() as Promise<void> | undefined;
    if (resumed?.then) {
      resumed.then(() => play(c)).catch(() => {});
      return;
    }
  }
  play(c);
}

/**
 * One voice: a tone with a short fade-in and an exponential decay.
 *
 * The fade-in is not cosmetic. A gain that jumps straight to full amplitude is
 * a step discontinuity, and a step is broadband click — which is most of what
 * made these read as *notification beeps* rather than as an instrument. Twelve
 * milliseconds is below the threshold where the onset feels soft, but it is
 * enough to remove the click.
 *
 * `delay` is scheduled on the audio clock rather than with `setTimeout`, so the
 * voices of a chord stay locked to each other even when the main thread is busy
 * — which, on the frame where a row is being animated out, it always is.
 */
interface Voice {
  frequency: number;
  /** Seconds from the first voice of the cue. */
  delay?: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  attack?: number;
}

function playVoices(voices: Voice[]) {
  withContext((c) => {
    const start = c.currentTime;
    for (const v of voices) {
      const at = start + (v.delay ?? 0);
      const volume = v.volume ?? 0.15;
      const attack = v.attack ?? 0.012;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = v.type ?? 'sine';
      osc.frequency.setValueAtTime(v.frequency, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(volume, at + attack);
      gain.gain.exponentialRampToValueAtTime(0.001, at + v.duration);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(at);
      osc.stop(at + v.duration);
    }
  });
}

function playTone(
  frequency: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume = 0.15,
) {
  playVoices([{ frequency, duration, type, volume }]);
}

export const webAudio = {
  /**
   * Ticking something off: a warm two-note chime that rings out.
   *
   * This was an 880 → 1320 Hz pair of 80ms blips, which is the shape of a
   * *notification* — high, bright, clipped, over before you have registered it.
   * The version below is the same gesture played like an instrument instead:
   *
   *   - lower, so it sits under speech rather than on top of it;
   *   - a perfect fifth (D5 + A5) over a quiet D4, so the three voices ring as
   *     one consonant note rather than two separate beeps;
   *   - a long exponential tail (~800ms) at low amplitude, so the sound decays
   *     rather than stops. The decay is what reads as "satisfying"; the tail is
   *     already inaudible for most of its length, which is why it can be this
   *     long without ever being in the way.
   *
   * The overlap guard in `sound.ts` deliberately frees the channel long before
   * the tail ends — see `CUE_MS` there.
   */
  success() {
    playVoices([
      // The body of the note.
      { frequency: 587.33, duration: 0.55, volume: 0.1 },
      // The fifth above, entering a fraction late so the chime blooms rather
      // than arriving as a block, and ringing longest.
      { frequency: 880, delay: 0.07, duration: 0.8, volume: 0.062, attack: 0.02 },
      // A quiet octave below for weight. Triangle, because a little harmonic
      // content down here reads as a struck object rather than a test tone.
      { frequency: 293.66, duration: 0.5, type: 'triangle', volume: 0.045, attack: 0.02 },
    ]);
  },

  /** Softer confirmation tap. */
  tap() {
    playTone(660, 0.06, 'sine', 0.08);
  },

  /**
   * Deliberately setting something down: a soft two-tone *descending* figure.
   *
   * Skipping is a valid choice, not a failure, so this is the calm mirror of
   * `success()` rather than a buzz — quieter, lower, and falling instead of
   * rising, so the two are never mistaken for each other.
   */
  release() {
    playTone(494, 0.09, 'sine', 0.09);
    setTimeout(() => playTone(370, 0.14, 'sine', 0.07), 70);
  },

  /** Gentle notification-like chime. */
  notify() {
    playTone(523, 0.1, 'sine', 0.1);
    setTimeout(() => playTone(659, 0.1, 'sine', 0.1), 100);
    setTimeout(() => playTone(784, 0.15, 'sine', 0.1), 200);
  },

  /** Rising celebratory arpeggio. */
  celebrate() {
    playTone(523, 0.1, 'triangle', 0.1);
    setTimeout(() => playTone(659, 0.1, 'triangle', 0.1), 80);
    setTimeout(() => playTone(784, 0.1, 'triangle', 0.1), 160);
    setTimeout(() => playTone(1047, 0.2, 'triangle', 0.1), 240);
  },
};
