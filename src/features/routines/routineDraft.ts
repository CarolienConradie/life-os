import type { RoutineTemplate } from '@/constants/routineTemplates';
import type { Routine, RoutineReminder, RoutineType } from '@/types';
import { createId } from '@/utils';

import type { DraftStepRow } from './DraggableStepEditor';

/** The routine's own time in the builder: none (its steps' earliest, else the
 *  type's), a start, or a done-by — one at most. */
export type TimeMode = 'auto' | 'start' | 'doneBy';

/** What the builder edits, before it is a routine. */
export interface RoutineDraft {
  name: string;
  type: RoutineType;
  days: number[];
  /** No day of its own (migration 0062). */
  onDemand?: boolean;
  /** Its own reminder (migration 0063). */
  reminder?: RoutineReminder;
  steps: DraftStepRow[];
  duration?: number;
  backupRoutineId?: string;
  timeMode: TimeMode;
  timeValue?: string;
}

/**
 * A routine as the builder edits it. With `copy`, the start of a new one:
 * "(copy)" on the name and a fresh id on every step, so ticking a step of one
 * never reads as the other's, and saving makes a second routine rather than
 * touching the first. Everything else carries over — steps, lengths,
 * essentials, habit links, days, its time and its Plan B — to change before
 * saving.
 */
export function draftFromRoutine(routine: Routine, { copy = false } = {}): RoutineDraft {
  return {
    name: copy ? `${routine.name} (copy)` : routine.name,
    type: routine.type,
    days: [...(routine.days ?? [])],
    onDemand: !!routine.onDemand,
    reminder: routine.reminder,
    steps: routine.steps.map((s) => ({
      key: copy ? createId('step') : s.id,
      title: s.title,
      timeBlock: s.timeBlock,
      durationMinutes: s.durationMinutes,
      essential: s.essential,
      habit: s.habit,
      note: s.note,
      url: s.url,
      optional: s.optional,
      days: s.days,
      emoji: s.emoji,
    })),
    duration: routine.durationMinutes,
    backupRoutineId: routine.backupRoutineId,
    timeMode: routine.doneBy ? 'doneBy' : routine.startTime ? 'start' : 'auto',
    timeValue: routine.doneBy ?? routine.startTime,
  };
}

/** A template's name, type, days and steps, for the builder to fill in. */
export function draftFromTemplate(
  template: RoutineTemplate,
): Pick<RoutineDraft, 'name' | 'type' | 'days' | 'steps'> {
  return {
    name: template.name,
    type: template.type,
    days: [...template.days],
    steps: template.steps.map((s) => ({
      key: createId('step'),
      title: s.title,
      durationMinutes: s.durationMinutes,
      essential: s.essential,
    })),
  };
}
