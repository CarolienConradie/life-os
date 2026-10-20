import type { Task } from '@/types';

import { isStepDone, stepDay, stepProgress, withStepToggled } from './taskSteps';

const TODAY = '2026-10-20';

const mk = (over: Partial<Task>): Task =>
  ({
    id: 't',
    userId: 'u',
    title: 'Meal plan',
    category: 'health',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    steps: [
      { id: 'a', title: 'Check the fridge', doneOn: TODAY },
      { id: 'b', title: 'Pick dinners' },
    ],
    ...over,
  }) as Task;

describe('task steps', () => {
  it('ticks a one-off’s step for good, whenever it was ticked', () => {
    const t = mk({ steps: [{ id: 'a', title: 'Check the fridge', doneOn: '2026-10-12' }] });
    expect(stepDay(t, TODAY, '2026-10-27')).toBe(TODAY);
    expect(isStepDone(t, t.steps![0]!, TODAY)).toBe(true);
  });

  it('ticks a repeat’s step for one occurrence, so the next starts fresh', () => {
    const t = mk({ recurrence: 'weekly', dueDate: TODAY });
    expect(stepDay(t, TODAY)).toBe(TODAY);
    expect(stepProgress(t, TODAY)).toEqual({ done: 1, total: 2 });
    expect(stepProgress(t, '2026-10-27')).toEqual({ done: 0, total: 2 });
    // Opened from next week's row, the steps are next week's.
    expect(stepDay(t, TODAY, '2026-10-27')).toBe('2026-10-27');
  });

  it('toggles one step, on and off, leaving the rest alone', () => {
    const t = mk({ recurrence: 'weekly', dueDate: TODAY });
    const on = withStepToggled(t, 'b', TODAY);
    expect(on).toEqual([
      { id: 'a', title: 'Check the fridge', doneOn: TODAY },
      { id: 'b', title: 'Pick dinners', doneOn: TODAY },
    ]);
    expect(withStepToggled({ ...t, steps: on }, 'a', TODAY)[0]).toEqual({
      id: 'a',
      title: 'Check the fridge',
    });
    // Ticked for last week: not done this week, so a tick is for this week's.
    const lastWeek = mk({
      recurrence: 'weekly',
      dueDate: TODAY,
      steps: [{ id: 'a', title: 'Check the fridge', doneOn: '2026-10-13' }],
    });
    expect(withStepToggled(lastWeek, 'a', TODAY)[0]!.doneOn).toBe(TODAY);
  });
});
