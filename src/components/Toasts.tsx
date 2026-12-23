import React from 'react';

import { MilestoneToast } from '@/components/MilestoneToast';
import { UndoToast } from '@/components/UndoToast';
import { useOpenSheetsStore } from '@/store/openSheetsStore';

/**
 * The undo toast and the streak milestone, drawn once, by whatever is on top:
 * the app itself, or the tray that covers it. Drawn only by the app, "Undo"
 * sat behind the task you had just ticked in its tray.
 */
export function Toasts({ sheet }: { sheet?: string }) {
  const top = useOpenSheetsStore((s) => s.open[s.open.length - 1]?.id);
  if (top !== sheet) return null;
  return (
    <>
      <UndoToast />
      <MilestoneToast />
    </>
  );
}
