import { useSettingsStore } from '@/store/settingsStore';
import { useToday } from '@/store/todayStore';
import type { GraceLevel } from '@/utils';

import { useCycle } from './useCycle';

export type GraceSource = 'none' | 'cycle' | 'manual';

/**
 * Whether the app should ease up right now.
 *
 * Two independent inputs:
 *
 *  - **Cycle phase** — `extra` during your period, `gentle` in the late-luteal
 *    window. Derived, and only available if there is cycle history to derive
 *    from.
 *  - **"Go easy on me"** — an explicit choice, good until `graceUntil`.
 *
 * The manual input exists because the derived one could never fire in the
 * shipped app: period logging lives on a retired route, so `cycleStore` is
 * always empty and every habit fell back to the unforgiving streak. Grace was
 * the most humane thing in the product and it had no way in.
 *
 * When both are active the cycle level wins, because it is the more specific
 * statement about why today is hard.
 */
export function useGraceMode(): { active: boolean; level: GraceLevel; source: GraceSource } {
  const { graceLevel } = useCycle();
  const graceUntil = useSettingsStore((s) => s.graceUntil);
  const graceFrom = useSettingsStore((s) => s.graceFrom);
  // Read through the day store so grace expires on rollover without a reload.
  const today = useToday();

  const manual = isManualGraceDay(today, { from: graceFrom, until: graceUntil });

  if (graceLevel !== 'none') return { active: true, level: graceLevel, source: 'cycle' };
  if (manual) return { active: true, level: 'gentle', source: 'manual' };
  return { active: false, level: 'none', source: 'none' };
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
