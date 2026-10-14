/**
 * The keys focus mode answers on a desktop keyboard: Space or Enter for done,
 * S to skip, P to pause or resume, + for a minute more, Escape to leave.
 *
 * Nothing with a modifier held — ⌘K still opens the palette — and nothing
 * while typing in a field, where Space is a space. Space and Enter on a button
 * press that button, as they do everywhere: done is for when no control has
 * the keyboard.
 */
export type FocusAction = 'done' | 'skip' | 'pause' | 'more' | 'leave';

export interface FocusKeyEvent {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  /** The event came from a text field or other editable element. */
  inField?: boolean;
  /** The event came from a button or other control with its own Space/Enter. */
  onControl?: boolean;
}

export function focusKeyAction(e: FocusKeyEvent): FocusAction | null {
  if (e.metaKey || e.ctrlKey || e.altKey || e.inField) return null;
  switch (e.key) {
    case ' ':
    case 'Enter':
      return e.onControl ? null : 'done';
    case 's':
    case 'S':
      return 'skip';
    case 'p':
    case 'P':
      return 'pause';
    case '+':
    case '=':
      return 'more';
    case 'Escape':
      return 'leave';
    default:
      return null;
  }
}
