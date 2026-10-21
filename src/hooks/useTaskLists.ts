import { useMemo } from 'react';

import { type TaskList, taskLists } from '@/features/tasks/taskLists';
import { useSettingsStore } from '@/store/settingsStore';

/** Every task list, in its order — archived ones too, flagged. */
export function useTaskLists(): TaskList[] {
  const custom = useSettingsStore((s) => s.customTaskCategories);
  return useMemo(() => taskLists(custom), [custom]);
}
