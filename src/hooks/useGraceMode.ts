import { useSettingsStore } from '@/store/settingsStore';
import { useToday } from '@/store/todayStore';

/**
 * Whether the app should ease up right now.
 *
 * One input: **"Go easy on me"** — an explicit choice, good until `graceUntil`.
 *
 * There used to be a second, derived from cycle phase (`extra` during a period,
 * `gentle` in the late-luteal window). It could never fire in the shipped app —
 * period logging lived on a route that was never registered, so the store it
 * read was always empty — and it went with the rest of that feature. The manual
 * window is what actually ran, and now it is the whole of it.
 */
export function useGraceMode(): { active: boolean } {
  const graceUntil = useSettingsStore((s) => s.graceUntil);
  const graceFrom = useSettingsStore((s) => s.graceFrom);
  // Read through the day store so grace expires on rollover without a reload.
  const today = useToday();

  return { active: isManualGraceDay(today, { from: graceFrom, until: graceUntil }) };
}

/**
 * Predicate form, for code outside React (streak maths). A day is forgiven if
 * it falls inside the explicit window.
 */
export function isManualGraceDay(date: string, window: { from?: string; until?: string }): boolean {
  const { from, until } = window;
  if (!from || !until) return false;
  return date >= from && date <= until;
}
