import { create } from 'zustand';

export interface Milestone {
  habitName: string;
  mark: number;
  /** "days", "weeks", "months", "stretches of 10 days" — `streakUnits`. */
  unit: string;
}

interface MilestoneState {
  entry: Milestone | null;
  show: (milestone: Milestone) => void;
  dismiss: () => void;
}

/** How long a milestone stays up. Long enough to read, short enough to be a moment. */
const SHOWN_MS = 4000;

let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * The one milestone on screen, if any. Separate from the undo toast: that one
 * carries an action and must never be crowded out by a celebration.
 */
export const useMilestoneStore = create<MilestoneState>((set) => ({
  entry: null,
  show(milestone) {
    if (timer) clearTimeout(timer);
    set({ entry: milestone });
    timer = setTimeout(() => {
      timer = null;
      set({ entry: null });
    }, SHOWN_MS);
  },
  dismiss() {
    if (timer) clearTimeout(timer);
    timer = null;
    set({ entry: null });
  },
}));
