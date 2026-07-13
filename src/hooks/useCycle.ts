import { useMemo } from 'react';

import { selectSortedPeriods, useCycleStore } from '@/store/cycleStore';
import { type CycleStatus, cycleStatus } from '@/utils';

/** Live cycle snapshot (phase, predictions, grace) derived from logged periods. */
export function useCycle(): CycleStatus {
  const periods = useCycleStore(selectSortedPeriods);
  return useMemo(() => cycleStatus(periods), [periods]);
}
