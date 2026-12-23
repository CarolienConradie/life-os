import type { ISODateString, Task } from '@/types';
import { isRecurring } from '@/utils';

/**
 * Whether "Plan for today" means anything for a task: a one-off not done, and
 * not already due by today — that's on today's list already — unless it's on
 * today's plan, to take off.
 */
export function offersPlanToday(task: Task, today: ISODateString): boolean {
  if (task.completed || isRecurring(task.recurrence)) return false;
  return task.plannedOn === today || !(task.dueDate && task.dueDate <= today);
}
