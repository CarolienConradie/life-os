import type { NewTaskInput } from '@/store/tasksStore';

import { taskEditPatches } from './taskEdit';

const opened: NewTaskInput = {
  title: 'Gym (moved)',
  description: undefined,
  category: 'health',
  priority: 'none',
  recurrence: 'daily',
  recurrenceDays: undefined,
  recurrenceAnchorDay: undefined,
  dueDate: '2026-10-19',
  dueTime: '18:00',
  reminderEnabled: true,
  tags: ['gym'],
  estimateMinutes: 45,
};

describe('taskEditPatches', () => {
  it('carries only what changed, so a series edit leaves the day’s exception behind', () => {
    // Opened on Thursday's occurrence, which has its own title; only the
    // estimate was changed.
    const { changed, occurrence, seriesOnly } = taskEditPatches(opened, {
      ...opened,
      estimateMinutes: 60,
    });
    expect(changed).toEqual({ estimateMinutes: 60 });
    expect(occurrence).toEqual({ estimateMinutes: 60 });
    expect(seriesOnly).toEqual({});
  });

  it('splits the fields an occurrence can carry from the series’ own', () => {
    const { occurrence, seriesOnly } = taskEditPatches(opened, {
      ...opened,
      title: 'Gym, short',
      dueTime: '07:00',
      tags: ['gym', 'am'],
      reminderEnabled: false,
    });
    expect(occurrence).toEqual({ title: 'Gym, short', dueTime: '07:00' });
    expect(seriesOnly).toEqual({ tags: ['gym', 'am'], reminderEnabled: false });
  });

  it('sees nothing changed when the form is saved as it opened', () => {
    expect(taskEditPatches(opened, { ...opened, tags: ['gym'] }).changed).toEqual({});
  });

  it('counts clearing a value as a change', () => {
    expect(taskEditPatches(opened, { ...opened, dueTime: undefined }).occurrence).toEqual({
      dueTime: undefined,
    });
  });
});
