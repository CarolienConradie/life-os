/**
 * Renders `assets/sounds/*.wav` from the cue definitions in
 * `src/utils/webAudio.ts`.
 *
 *   node scripts/render-sounds.mjs            # all cues
 *   node scripts/render-sounds.mjs success    # one cue
 *
 * ── Why this exists ─────────────────────────────────────────────────────────
 *
 * The sound language is designed once, as Web Audio voices. The web synthesises
 * them live; native cannot, so it plays the same voices rendered to files. That
 * arrangement was already true — but the rendering was done by hand, off the
 * record, which meant the only way to change a sound on both platforms was to
 * change the code and then reproduce an offline step nobody had written down.
 *
 * The VOICES table below is the same data `webAudio.ts` passes to
 * `playVoices`. **Change both together**, or the phone and the browser stop
 * agreeing about what completing a task sounds like.
 *
 * 22 kHz mono 16-bit: the highest tone is 1320 Hz, so more bandwidth buys
 * nothing, and an uncompressed file has no decode step before it plays.
 */

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLE_RATE = 22050;
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');

/** Mirrors the cue definitions in src/utils/webAudio.ts. */
const VOICES = {
  success: [
    { frequency: 587.33, duration: 0.55, volume: 0.1 },
    { frequency: 880, delay: 0.07, duration: 0.8, volume: 0.062, attack: 0.02 },
    { frequency: 293.66, duration: 0.5, type: 'triangle', volume: 0.045, attack: 0.02 },
  ],
  tap: [{ frequency: 660, duration: 0.06, volume: 0.08 }],
  release: [
    { frequency: 494, duration: 0.09, volume: 0.09 },
    { frequency: 370, delay: 0.07, duration: 0.14, volume: 0.07 },
  ],
  notify: [
    { frequency: 523, duration: 0.1, volume: 0.1 },
    { frequency: 659, delay: 0.1, duration: 0.1, volume: 0.1 },
    { frequency: 784, delay: 0.2, duration: 0.15, volume: 0.1 },
  ],
  celebrate: [
    { frequency: 523, duration: 0.1, type: 'triangle', volume: 0.1 },
    { frequency: 659, delay: 0.08, duration: 0.1, type: 'triangle', volume: 0.1 },
    { frequency: 784, delay: 0.16, duration: 0.1, type: 'triangle', volume: 0.1 },
    { frequency: 1047, delay: 0.24, duration: 0.2, type: 'triangle', volume: 0.1 },
  ],
};

/** One oscillator sample. Only the two shapes the cues actually use. */
function wave(type, phase) {
  if (type === 'triangle') return 2 * Math.abs(2 * (phase - Math.floor(phase + 0.5))) - 1;
  return Math.sin(2 * Math.PI * phase);
}

/**
 * The Web Audio envelope, sample by sample: a linear ramp from silence to
 * `volume` over `attack`, then `exponentialRampToValueAtTime(0.001, duration)`
 * — which is a geometric decay between those two endpoints, not a linear one.
 */
function envelope(t, { duration, volume = 0.15, attack = 0.012 }) {
  if (t < attack) return (t / attack) * volume;
  const from = Math.max(volume, 0.0002);
  return from * Math.pow(0.001 / from, (t - attack) / Math.max(duration - attack, 1e-6));
}

function render(voices) {
  const totalSeconds = Math.max(...voices.map((v) => (v.delay ?? 0) + v.duration));
  const frames = Math.ceil(totalSeconds * SAMPLE_RATE);
  const samples = new Float32Array(frames);

  for (const voice of voices) {
    const start = Math.round((voice.delay ?? 0) * SAMPLE_RATE);
    const length = Math.round(voice.duration * SAMPLE_RATE);
    for (let i = 0; i < length && start + i < frames; i++) {
      const t = i / SAMPLE_RATE;
      samples[start + i] +=
        wave(voice.type ?? 'sine', (voice.frequency * t) % 1) * envelope(t, voice);
    }
  }

  // A short fade at the very end. The voices decay to 0.001 rather than to
  // zero, and stopping on a non-zero sample is a step — the same click the
  // attack ramp exists to avoid, arriving at the other end of the note.
  const fade = Math.min(Math.round(0.008 * SAMPLE_RATE), frames);
  for (let i = 0; i < fade; i++) samples[frames - fade + i] *= 1 - i / fade;

  return samples;
}

function toWav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }

  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);

  return Buffer.concat([header, data]);
}

const requested = process.argv.slice(2);
const cues = requested.length > 0 ? requested : Object.keys(VOICES);

for (const cue of cues) {
  const voices = VOICES[cue];
  if (!voices) {
    console.error(`Unknown cue "${cue}". Known: ${Object.keys(VOICES).join(', ')}`);
    process.exitCode = 1;
    continue;
  }
  const wav = toWav(render(voices));
  const path = join(OUT_DIR, `${cue}.wav`);
  writeFileSync(path, wav);
  console.log(`${cue}.wav — ${(wav.length / 1024).toFixed(1)} KB`);
}
