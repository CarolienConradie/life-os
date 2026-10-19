import type { RoutineStep } from '@/types';

/**
 * Spoken step names in focus mode: "Shower and get ready, 15 minutes" as each
 * step comes up, and — if wanted — "Five minutes left". The browser's own
 * speech (`speechSynthesis`), so nothing leaves the device; where it isn't
 * there, the setting isn't offered.
 */

const FIVE_MIN = 5 * 60_000;

/** Whether this device can speak: the browser's speech synthesis. */
export function speechAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof (globalThis as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance ===
      'function'
  );
}

/** What is said as a step comes up: its name, as words — no emoji, "+" and
 *  "&" as "and" — then its length. */
export function stepAnnouncement(step: Pick<RoutineStep, 'title' | 'durationMinutes'>): string {
  const name = step.title
    .replace(/\s*[+&]\s*/g, ' and ')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const minutes = step.durationMinutes;
  return minutes ? `${name}, ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}` : name;
}

/** The moment to say "Five minutes left": the step's time left just went from
 *  over five minutes to five or under, seen live. A step that starts with five
 *  or fewer minutes has nothing to warn of. */
export function crossedFiveMinutes(before: number | null, now: number): boolean {
  return before !== null && before > FIVE_MIN && now <= FIVE_MIN && now > 0;
}

/** Say it, cutting off anything still being said — the step you're on now is
 *  the one that matters. */
export function speak(text: string): void {
  if (!speechAvailable()) return;
  try {
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  } catch {
    /* speech is a convenience — never let it break the run */
  }
}

/** The last thing said, and when — kept outside any component, so a remount
 *  or a flicker of focus can't make the same step be announced twice. */
let lastSaid: { key: string; at: number } | null = null;

/** How soon the same announcement may be made again: coming back to focus on
 *  the same step a while later says it again; a re-render a moment later
 *  doesn't. */
export const REPEAT_AFTER_MS = 30_000;

/** Say it, unless the same `key` was said within `REPEAT_AFTER_MS`. True when
 *  it was said. */
export function speakOnce(key: string, text: string, now: number = Date.now()): boolean {
  if (lastSaid && lastSaid.key === key && now - lastSaid.at < REPEAT_AFTER_MS) return false;
  lastSaid = { key, at: now };
  speak(text);
  return true;
}

export function stopSpeaking(): void {
  if (!speechAvailable()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
}
