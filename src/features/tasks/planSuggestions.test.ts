import type { Task } from '@/types';

import { offersPlanToday } from './planSuggestions';

describe('offersPlanToday', () => {
  const today = '2026-10-20';
  const t = (over: Partial<Task>): Task =>
    ({ id: 'x', title: 'x', recurrence: 'none', completed: false, ...over }) as Task;

  it('offers a one-off not yet due, and one on today’s plan to take off', () => {
    expect(offersPlanToday(t({}), today)).toBe(true);
    expect(offersPlanToday(t({ dueDate: '2026-10-23' }), today)).toBe(true);
    expect(offersPlanToday(t({ dueDate: today, plannedOn: today }), today)).toBe(true);
  });

  it('leaves out work already due, done, or repeating', () => {
    expect(offersPlanToday(t({ dueDate: today }), today)).toBe(false);
    expect(offersPlanToday(t({ dueDate: '2026-10-18' }), today)).toBe(false);
    expect(offersPlanToday(t({ completed: true }), today)).toBe(false);
    expect(offersPlanToday(t({ recurrence: 'daily' }), today)).toBe(false);
  });
});
