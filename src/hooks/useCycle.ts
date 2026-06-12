import { useMemo } from 'react';

import { useCycleStore, selectSortedPeriods } from '@/store/cycleStore';
import { cycleStatus, type CycleStatus } from '@/utils';

/** Live cycle snapshot (phase, predictions, grace) derived from logged periods. */
export function useCycle(): CycleStatus {
  const periods = useCycleStore(selectSortedPeriods);
  return useMemo(() => cycleStatus(periods), [periods]);
}
