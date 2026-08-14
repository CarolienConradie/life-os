import type { RoutineType } from '@/types';
import { isUuid } from '@/utils/id';

/**
 * Routine taxonomy. The four types are *contexts* (not just clock times):
 * Morning and Evening apply any day, while the midday block is Workday on
 * weekdays and Weekend on Sat/Sun. `activeRoutineType` encodes that so the
 * dashboard can surface the right routine for "now".
 */

export interface RoutineTypeMeta {
  id: RoutineType;
  label: string;
  description: string;
  icon: string; // Ionicons name
  color: string;
  window: string; // human-readable time window
}

export const ROUTINE_TYPES: RoutineTypeMeta[] = [
  {
    id: 'morning',
    label: 'Morning',
    description: 'Start the day with intention',
    icon: 'sunny-outline',
    color: '#7E9B8A',
    window: 'Before 11am',
  },
  {
    id: 'workday',
    label: 'Workday',
    description: 'Focused weekday hours',
    icon: 'briefcase-outline',
    color: '#6B86A8',
    window: 'Weekdays, 11am–6pm',
  },
  {
    id: 'evening',
    label: 'Evening',
    description: 'Wind down and reflect',
    icon: 'moon-outline',
    color: '#8A7CA8',
    window: 'After 6pm',
  },
  {
    id: 'weekend',
    label: 'Weekend',
    description: 'Rest and recharge',
    icon: 'cafe-outline',
    color: '#B5836A',
    window: 'Sat & Sun',
  },
];

export const ROUTINE_TYPE_BY_ID: Record<string, RoutineTypeMeta> = ROUTINE_TYPES.reduce(
  (acc, t) => {
    acc[t.id] = t;
    return acc;
  },
  {} as Record<string, RoutineTypeMeta>,
);

/**
 * Fallback meta for user-defined routine types that aren't in ROUTINE_TYPES.
 * Callers should try customRoutineTypes from Settings first, then this.
 *
 * Custom type ids are generated uuids, so title-casing the id — which is what
 * this used to do unconditionally — printed a raw uuid as the routine's label
 * and group header whenever the category itself hadn't arrived yet. "Custom"
 * is vague but honest; the real label appears as soon as the profile syncs.
 */
export function fallbackRoutineTypeMeta(id: string): RoutineTypeMeta {
  return {
    id,
    label: isUuid(id) ? 'Custom' : id.charAt(0).toUpperCase() + id.slice(1),
    description: 'Custom routine',
    icon: 'time-outline',
    color: '#7E9B8A',
    window: '',
  };
}

/** The routine context that applies right now. */
export function activeRoutineType(date: Date = new Date()): RoutineType {
  const day = date.getDay(); // 0 Sun … 6 Sat
  const isWeekend = day === 0 || day === 6;
  const hour = date.getHours();
  if (hour < 11) return 'morning';
  if (hour >= 18) return 'evening';
  return isWeekend ? 'weekend' : 'workday';
}

/** Preset time blocks offered when assigning a time to a step. */
export const TIME_BLOCKS: string[] = [
  '05:30',
  '06:00',
  '06:30',
  '07:00',
  '07:30',
  '08:00',
  '08:30',
  '09:00',
  '09:30',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
  '20:00',
  '21:00',
  '21:30',
  '22:00',
];
