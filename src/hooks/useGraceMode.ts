import type { GraceLevel } from '@/utils';

import { useCycle } from './useCycle';

/**
 * Whether the app should ease up right now, derived from the current cycle
 * phase. `extra` during your period, `gentle` in the late-luteal (PMS) window.
 */
export function useGraceMode(): { active: boolean; level: GraceLevel } {
  const { graceLevel } = useCycle();
  return { active: graceLevel !== 'none', level: graceLevel };
}
