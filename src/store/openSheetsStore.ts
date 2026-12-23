import { create } from 'zustand';

interface OpenSheet {
  id: string;
  /** The tray this one was opened from, when it sits inside it. */
  from: string | null;
}

interface OpenSheetsState {
  /** The trays and pop-ups on screen, the top one last. */
  open: OpenSheet[];
  opened: (sheet: OpenSheet) => void;
  closed: (id: string) => void;
}

/**
 * Which tray or pop-up is on top. A tray covers everything mounted under it,
 * so the undo toast has to be drawn by the top one, and ⌘K has to wait.
 */
export const useOpenSheetsStore = create<OpenSheetsState>((set) => ({
  open: [],
  opened: (sheet) =>
    set((s) => {
      // Two shown at once report the inner one first, as React runs effects
      // from the inside out. The outer one still goes under it.
      const inner = s.open.findIndex((o) => o.from === sheet.id);
      const at = inner < 0 ? s.open.length : inner;
      return { open: [...s.open.slice(0, at), sheet, ...s.open.slice(at)] };
    }),
  closed: (id) => set((s) => ({ open: s.open.filter((o) => o.id !== id) })),
}));
