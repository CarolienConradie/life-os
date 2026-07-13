import { useMemo } from 'react';

import {
  fallbackRoutineTypeMeta,
  ROUTINE_TYPE_BY_ID,
  type RoutineTypeMeta,
} from '@/constants/routines';
import { useSettingsStore } from '@/store/settingsStore';

/**
 * Resolve a routine type id (built-in OR user-defined) to its display meta.
 * Falls through: built-in → custom (from Settings) → generic default. Safe on
 * unknown ids so the UI never crashes on renamed/removed types.
 */
export function useRoutineTypeMeta(id: string | undefined): RoutineTypeMeta {
  const customTypes = useSettingsStore((s) => s.customRoutineTypes);
  return useMemo(() => {
    if (!id) return fallbackRoutineTypeMeta('routine');
    const builtIn = ROUTINE_TYPE_BY_ID[id];
    if (builtIn) return builtIn;
    const custom = customTypes.find((c) => c.id === id);
    if (custom) {
      return {
        id: custom.id,
        label: custom.label,
        description: 'Custom routine',
        icon: custom.icon,
        color: custom.color,
        window: '',
      };
    }
    return fallbackRoutineTypeMeta(id);
  }, [id, customTypes]);
}
