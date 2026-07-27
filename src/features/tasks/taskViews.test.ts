import type { Task } from '@/types';
import { addDays, todayISO } from '@/utils/date';

import { buildSections, makeComparator } from './taskViews';

function mk(over: Partial<Task> = {}): Task {
  return {
    id: 't1',
    userId: 'u1',
    title: 'Task',
    category: 'personal',
    priority: 'medium',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

describe('makeComparator — manual order', () => {
  const cmp = makeComparator('manual');

  it('orders by sortIndex ascending', () => {
    const a = mk({ id: 'a', sortIndex: 2 });
    const b = mk({ id: 'b', sortIndex: 0 });
    const c = mk({ id: 'c', sortIndex: 1 });
    expect([a, b, c].sort(cmp).map((t) => t.id)).toEqual(['b', 'c', 'a']);
  });

  it('places never-reordered tasks after explicitly ordered ones', () => {
    const ordered = mk({ id: 'ordered', sortIndex: 5 });
    const untouched = mk({ id: 'untouched' });
    expect([untouched, ordered].sort(cmp).map((t) => t.id)).toEqual(['ordered', 'untouched']);
  });

  it('falls back to due date when neither task has been reordered', () => {
    const later = mk({ id: 'later', dueDate: '2026-03-02' });
    const sooner = mk({ id: 'sooner', dueDate: '2026-03-01' });
    expect([later, sooner].sort(cmp).map((t) => t.id)).toEqual(['sooner', 'later']);
  });

  it('sortIndex 0 is respected and not treated as absent', () => {
    const zero = mk({ id: 'zero', sortIndex: 0, dueDate: '2026-12-31' });
    const early = mk({ id: 'early', dueDate: '2026-01-01' });
    expect([early, zero].sort(cmp).map((t) => t.id)).toEqual(['zero', 'early']);
  });
});

describe('buildSections — Today "Completed"', () => {
  it('includes a recurring task completed today (whose due date has rolled forward)', () => {
    const today = todayISO();
    const recur = mk({
      id: 'rec',
      recurrence: 'daily',
      dueDate: addDays(today, 1), // rolled forward after completion
      completionLog: [{ date: today, status: 'completed', completedAt: `${today}T09:00:00.000Z` }],
    });
    const done = buildSections([recur], 'today', 'all', 'due').find((s) => s.key === 'done');
    expect(done).toBeDefined();
    expect(done!.data.some((item) => 'task' in item && item.task.id === 'rec')).toBe(true);
  });

  it('omits the Completed section when nothing was finished today', () => {
    const open = mk({ id: 'open', dueDate: todayISO() });
    const sections = buildSections([open], 'today', 'all', 'due');
    expect(sections.find((s) => s.key === 'done')).toBeUndefined();
  });
});
