import type { GoalHorizon, GoalType } from '@/types';
import { addDays, todayISO } from '@/utils/date';

/**
 * Goal taxonomy. Five long-horizon areas, each with a calm colour + icon used
 * across the goals list, detail and dashboard summary.
 */
export interface GoalTypeMeta {
  id: GoalType;
  label: string;
  icon: string; // Ionicons name
  color: string;
}

export const GOAL_TYPES: GoalTypeMeta[] = [
  { id: 'fitness', label: 'Fitness', icon: 'barbell-outline', color: '#C2705A' },
  { id: 'learning', label: 'Learning', icon: 'book-outline', color: '#C29A3B' },
  { id: 'career', label: 'Career', icon: 'briefcase-outline', color: '#6B86A8' },
  { id: 'growth', label: 'Personal Growth', icon: 'leaf-outline', color: '#7E9B8A' },
  { id: 'mindset', label: 'Mindset', icon: 'sparkles-outline', color: '#8A7CA8' },
];

/** Time horizons, longest → shortest. */
export const GOAL_HORIZONS: { id: GoalHorizon; label: string }[] = [
  { id: 'vision', label: 'Vision' },
  { id: 'year', label: 'This year' },
  { id: 'quarter', label: 'This quarter' },
  { id: 'month', label: 'This month' },
  { id: 'week', label: 'This week' },
];

export const GOAL_HORIZON_LABEL: Record<GoalHorizon, string> = {
  vision: 'Vision',
  year: 'This year',
  quarter: 'This quarter',
  month: 'This month',
  week: 'This week',
};

/** Horizons ranked longest → shortest; index 0 is the highest/longest horizon. */
export const GOAL_HORIZON_ORDER: GoalHorizon[] = ['vision', 'year', 'quarter', 'month', 'week'];

/** Lower rank = higher/longer horizon. A valid rollup parent ranks below its child. */
export function horizonRank(h: GoalHorizon): number {
  return GOAL_HORIZON_ORDER.indexOf(h);
}

export const GOAL_TYPE_BY_ID: Record<GoalType, GoalTypeMeta> = GOAL_TYPES.reduce(
  (acc, t) => {
    acc[t.id] = t;
    return acc;
  },
  {} as Record<GoalType, GoalTypeMeta>,
);

/** Adds whole months to an ISO date, clamping the day to the target month. */
function addMonths(date: string, months: number): string {
  const d = new Date(`${date}T00:00:00`);
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + months + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + months, Math.min(day, target))
    .toISOString()
    .slice(0, 10);
}

/** Target-date presets offered when creating a goal. */
export function targetDatePresets(): { label: string; value?: string }[] {
  const today = todayISO();
  return [
    { label: 'No date', value: undefined },
    { label: '1 month', value: addMonths(today, 1) },
    { label: '3 months', value: addMonths(today, 3) },
    { label: '6 months', value: addMonths(today, 6) },
    { label: '1 year', value: addDays(today, 365) },
  ];
}
