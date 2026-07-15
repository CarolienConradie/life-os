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

function playTone(
  frequency: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume = 0.15,
) {
  const c = getContext();
  if (!c) return;
  if (c.state === 'suspended') void c.resume();

  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, c.currentTime);
  gain.gain.setValueAtTime(volume, c.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(c.currentTime);
  osc.stop(c.currentTime + duration);
}

export const webAudio = {
  /** A pleasant task-complete ding (two-tone chime). */
  success() {
    playTone(880, 0.08, 'sine', 0.12);
    setTimeout(() => playTone(1320, 0.12, 'sine', 0.1), 60);
  },

  /** Softer confirmation tap. */
  tap() {
    playTone(660, 0.06, 'sine', 0.08);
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
