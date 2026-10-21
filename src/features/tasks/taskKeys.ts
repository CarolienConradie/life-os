/**
 * The Tasks tab's keys on a desktop (item 13): move through the list and act on
 * the task under the cursor without reaching for the mouse. A key with ⌘, Ctrl
 * or Alt is left alone — those belong to the browser and the palette — and
 * typing in a field is typing, as in routines' focus keys.
 */

export type TaskKeyAction =
  | 'next'
  | 'prev'
  | 'done'
  | 'edit'
  | 'open'
  | 'planToday'
  | 'skip'
  | 'reschedule'
  | 'delete'
  | 'search'
  | 'capture'
  | 'escape';

export interface TaskKeyInput {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  /** Focus is in a text field. */
  inField?: boolean;
}

const KEYS: Record<string, TaskKeyAction> = {
  j: 'next',
  ArrowDown: 'next',
  k: 'prev',
  ArrowUp: 'prev',
  x: 'done',
  e: 'edit',
  Enter: 'open',
  o: 'open',
  t: 'planToday',
  s: 'skip',
  r: 'reschedule',
  Delete: 'delete',
  Backspace: 'delete',
  '/': 'search',
  n: 'capture',
  Escape: 'escape',
};

export function taskKeyAction(input: TaskKeyInput): TaskKeyAction | null {
  if (input.metaKey || input.ctrlKey || input.altKey) return null;
  // In a field only Escape means anything: it leaves the field for the list.
  if (input.inField) return input.key === 'Escape' ? 'escape' : null;
  return KEYS[input.key] ?? KEYS[input.key.toLowerCase()] ?? null;
}

/** Every id from `from` to `to` in `ids`' order, both ends included — a
 *  shift-click's range. Just `to` when `from` isn't among them. */
export function rangeBetween(ids: string[], from: string, to: string): string[] {
  const a = ids.indexOf(from);
  const b = ids.indexOf(to);
  if (b < 0) return [];
  if (a < 0) return [to];
  return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/** The keys, for the line under the list. */
export const TASK_KEYS_HINT =
  'j / k move · x done · e edit · Enter open · t today · s skip · r reschedule · ⌫ delete · / search · n new';
