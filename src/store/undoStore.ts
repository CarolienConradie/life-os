import { create } from 'zustand';

/** The toast's icon for undoing a decision about the day rather than a deletion. */
export const DAY_UNDO_ICON = 'arrow-undo-outline';

interface UndoEntry {
  id: string;
  message: string;
  /** An Ionicons name for what is being undone. A deletion shows the bin; a
   *  decision about the day (a skip, a swap, a stop) shows an undo arrow, so it
   *  doesn't read as something thrown away. */
  icon: string;
  /** Called when the user taps "Undo". */
  onUndo: () => void;
  /** ms until the toast auto-dismisses. */
  expiresAt: number;
}

interface UndoState {
  entry: UndoEntry | null;
  push: (message: string, onUndo: () => void, timeoutMs?: number, icon?: string) => void;
  dismiss: () => void;
  undo: () => void;
}

/**
 * Handle for the auto-dismiss timer. Module-level because only one toast is
 * ever shown, and the timer must be cancellable from `push`/`dismiss`/`undo` —
 * previously each push left its timer running forever, so a burst of deletes
 * accumulated timers that each held their entry's closure alive.
 */
let dismissTimer: ReturnType<typeof setTimeout> | null = null;

/** Monotonic id source. `Date.now()` alone collided for two pushes inside the
 *  same millisecond, letting a stale timer dismiss the *newer* toast. */
let seq = 0;

function clearDismissTimer() {
  if (dismissTimer !== null) {
    clearTimeout(dismissTimer);
    dismissTimer = null;
  }
}

/**
 * A tiny global toast queue for "you can undo that" prompts. Only one entry
 * shows at a time — a new push replaces the old one (accepting the previous
 * delete as committed).
 */
export const useUndoStore = create<UndoState>((set, get) => ({
  entry: null,

  push(message, onUndo, timeoutMs = 5000, icon = 'trash-outline') {
    clearDismissTimer();
    const id = `undo-${Date.now()}-${++seq}`;
    const expiresAt = Date.now() + timeoutMs;
    set({ entry: { id, message, icon, onUndo, expiresAt } });
    dismissTimer = setTimeout(() => {
      dismissTimer = null;
      // Guard on id as well: a replacement toast must not be cleared by the
      // previous one's timer.
      if (get().entry?.id === id) set({ entry: null });
    }, timeoutMs);
  },

  dismiss() {
    clearDismissTimer();
    set({ entry: null });
  },

  undo() {
    const e = get().entry;
    if (!e) return;
    clearDismissTimer();
    e.onUndo();
    set({ entry: null });
  },
}));
