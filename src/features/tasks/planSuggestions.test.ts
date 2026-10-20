import type { Task } from '@/types';

import { offersPlanToday, planSuggestions } from './planSuggestions';

const TODAY = '2026-10-20';

function mk(id: string, over: Partial<Task> = {}): Task {
  return {
    id,
    userId: 'u',
    title: id,
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  } as Task;
}

const ids = (list: Task[]) => list.map((t) => t.id);

describe('planSuggestions', () => {
  const tasks = [
    mk('planned', { plannedOn: TODAY }),
    mk('yesterday', { plannedOn: '2026-10-19' }),
    mk('dueThu', { dueDate: '2026-10-22' }),
    mk('dueNextWeek', { dueDate: '2026-10-27' }),
    mk('dueToday', { dueDate: TODAY }),
    mk('overdue', { dueDate: '2026-10-15' }),
    mk('anyOld', { createdAt: '2026-10-02T08:00:00.000Z' }),
    mk('anyNew', { createdAt: '2026-10-19T08:00:00.000Z' }),
    mk('parked', { someday: true }),
    mk('done', { completed: true, completedAt: '2026-10-19T10:00:00.000Z' }),
    mk('repeat', { recurrence: 'daily', dueDate: '2026-10-21' }),
  ];
  const s = planSuggestions(tasks, TODAY);

  it('offers what was planned before and not done, rather than calling it overdue', () => {
    expect(ids(s.fromBefore)).toEqual(['yesterday']);
    expect(ids(s.planned)).toEqual(['planned']);
  });

  it('offers what is due in the next three days, soonest first', () => {
    expect(ids(s.dueSoon)).toEqual(['dueThu']);
  });

  it('offers undated work newest first, and parked work apart', () => {
    expect(ids(s.anytime)).toEqual(['anyNew', 'anyOld']);
    expect(ids(s.someday)).toEqual(['parked']);
  });

  it('leaves out what is already due today, done, or repeating', () => {
    const all = [...s.planned, ...s.fromBefore, ...s.dueSoon, ...s.anytime, ...s.someday];
    for (const id of ['dueToday', 'overdue', 'done', 'repeat']) expect(ids(all)).not.toContain(id);
  });
});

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
