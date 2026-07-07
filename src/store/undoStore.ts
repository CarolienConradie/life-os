import { create } from 'zustand';

interface UndoEntry {
  id: string;
  message: string;
  /** Called when the user taps "Undo". */
  onUndo: () => void;
  /** ms until the toast auto-dismisses. */
  expiresAt: number;
}

interface UndoState {
  entry: UndoEntry | null;
  push: (message: string, onUndo: () => void, timeoutMs?: number) => void;
  dismiss: () => void;
  undo: () => void;
}

/**
 * A tiny global toast queue for "you can undo that" prompts. Only one entry
 * shows at a time — a new push replaces the old one (accepting the previous
 * delete as committed).
 */
export const useUndoStore = create<UndoState>((set, get) => ({
  entry: null,

  push(message, onUndo, timeoutMs = 5000) {
    const id = `undo-${Date.now()}`;
    const expiresAt = Date.now() + timeoutMs;
    set({ entry: { id, message, onUndo, expiresAt } });
    setTimeout(() => {
      if (get().entry?.id === id) set({ entry: null });
    }, timeoutMs);
  },

  dismiss() {
    set({ entry: null });
  },

  undo() {
    const e = get().entry;
    if (!e) return;
    e.onUndo();
    set({ entry: null });
  },
}));
