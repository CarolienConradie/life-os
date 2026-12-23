import type { AppStackParamList } from './types';

/**
 * What opens on top of where you are, instead of taking you somewhere: a tray
 * on the phone, a pop-up on a desktop. Each of these screens draws its own with
 * `useSheetRoute`. Every other route is a place, and fills the screen.
 */
export const SHEET_ROUTES = [
  'TaskDetail',
  'HabitDetail',
  'RoutineDetail',
  'RoutineBuilder',
  'StateCheckIn',
  'QuickMood',
  'MorningMindset',
  'Reflection',
] as const satisfies readonly (keyof AppStackParamList)[];

export type SheetRoute = (typeof SHEET_ROUTES)[number];

const names: ReadonlySet<string> = new Set(SHEET_ROUTES);

export const isSheetRoute = (name: string): name is SheetRoute => names.has(name);
