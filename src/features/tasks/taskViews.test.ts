import type { Task } from '@/types';
import { bucketTasksForDay } from '@/utils';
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

/** A section's item ids, whether the row is a bare task or an occurrence. */
function idOf(item: { id: string } | { task: { id: string } }): string {
  return 'task' in item ? item.task.id : item.id;
}

describe('the Today view and the Today card agree', () => {
  const today = todayISO();

  /** A daily recurring task whose occurrence for today carries `status`. */
  function recurring(id: string, status: 'completed' | 'skipped' | 'missed'): Task {
    return mk({
      id,
      title: id,
      dueDate: today,
      recurrence: 'daily',
      completionLog: [{ date: today, status, completedAt: `${today}T09:00:00.000Z` }],
    });
  }

  it('does not list a skipped occurrence as still due', () => {
    // The regression this whole split fixes: the Tasks tab filtered on
    // `!completed` alone, so a task skipped for today sat in "Today" as though
    // it were waiting — while the Today card had dropped it entirely.
    const sections = buildSections([recurring('skipped-one', 'skipped')], 'today', 'all', 'due');
    const due = sections.find((s) => s.key === 'today');

    expect(due?.data.map(idOf)).not.toContain('skipped-one');
  });

  it('lists it under "Set aside today" instead', () => {
    const sections = buildSections([recurring('skipped-one', 'skipped')], 'today', 'all', 'due');
    const aside = sections.find((s) => s.key === 'skipped');

    expect(aside?.data.map(idOf)).toEqual(['skipped-one']);
  });

  it('files a missed occurrence in the same place as a skipped one', () => {
    const sections = buildSections([recurring('missed-one', 'missed')], 'today', 'all', 'due');

    expect(sections.find((s) => s.key === 'today')?.data.map(idOf)).not.toContain('missed-one');
    expect(sections.find((s) => s.key === 'skipped')?.data.map(idOf)).toEqual(['missed-one']);
  });

  it('leaves a completed occurrence in the done section, not set aside', () => {
    const sections = buildSections([recurring('done-one', 'completed')], 'today', 'all', 'due');

    expect(sections.find((s) => s.key === 'skipped')).toBeUndefined();
    expect(sections.find((s) => s.key === 'done')?.data.map(idOf)).toEqual(['done-one']);
  });

  it('still lists an untouched task as due today', () => {
    const sections = buildSections([mk({ id: 'plain', dueDate: today })], 'today', 'all', 'due');

    expect(sections.find((s) => s.key === 'today')?.data.map(idOf)).toEqual(['plain']);
  });
});

describe('buildSections — catching up on overdue work', () => {
  it('keeps a one-off ticked late out of today’s Completed section', () => {
    const today = todayISO();
    const late = mk({
      id: 'late',
      dueDate: addDays(today, -1),
      completed: true,
      completedAt: `${today}T09:00:00.000Z`,
    });
    const sections = buildSections([late], 'today', 'all', 'due');
    expect(sections.find((s) => s.key === 'done')).toBeUndefined();
    // And it is not still owed either — it is finished, filed under yesterday.
    expect(sections.find((s) => s.key === 'overdue')).toBeUndefined();
  });

  it('shows today’s occurrence after yesterday’s was set aside', () => {
    const today = todayISO();
    const daily = mk({
      id: 'daily',
      recurrence: 'daily',
      dueDate: today, // rolled forward by the skip
      completionLog: [
        {
          date: addDays(today, -1),
          status: 'skipped',
          completedAt: `${today}T08:00:00.000Z`,
        },
      ],
    });
    const sections = buildSections([daily], 'today', 'all', 'due');
    expect(sections.find((s) => s.key === 'today')?.data).toHaveLength(1);
    expect(sections.find((s) => s.key === 'skipped')).toBeUndefined();
  });
});

describe('the Tasks tab’s Today and the Today card agree', () => {
  const today = todayISO();
  const now = new Date().toISOString();
  const tasks: Task[] = [
    mk({ id: 'open', dueDate: today }),
    mk({ id: 'overdue', dueDate: addDays(today, -2) }),
    mk({ id: 'oneOffDone', dueDate: today, completed: true, completedAt: now }),
    mk({
      id: 'dailyDone',
      recurrence: 'daily',
      dueDate: addDays(today, 1),
      completionLog: [{ date: today, status: 'completed', completedAt: now }],
    }),
    // Ticked ahead today: tomorrow's occurrence, its due date still today.
    mk({
      id: 'doneAhead',
      recurrence: 'daily',
      dueDate: today,
      completionLog: [{ date: addDays(today, 1), status: 'completed', completedAt: now }],
    }),
    mk({
      id: 'skipped',
      recurrence: 'weekly',
      dueDate: addDays(today, 6),
      completionLog: [{ date: addDays(today, -1), status: 'skipped', completedAt: now }],
    }),
  ];

  it('lists the same tasks, done ahead included', () => {
    const sections = buildSections(tasks, 'today', 'all', 'due');
    const ids = (key: string) =>
      (sections.find((s) => s.key === key)?.data ?? []).map((i) =>
        'task' in i ? i.task.id : i.id,
      );
    const card = bucketTasksForDay(tasks, today);
    expect([...ids('overdue'), ...ids('today')].sort()).toEqual(card.open.map((t) => t.id).sort());
    expect(ids('skipped')).toEqual(card.skipped.map((t) => t.id));
    expect(ids('done').sort()).toEqual(card.done.map((t) => t.id).sort());
    expect(ids('done')).toContain('doneAhead');
  });

  it('marks a repeating task’s done row as today’s, so a tap un-ticks the day', () => {
    const done = buildSections(tasks, 'today', 'all', 'due').find((s) => s.key === 'done')!;
    const ahead = done.data.find((i) => 'task' in i && i.task.id === 'doneAhead');
    expect(ahead).toMatchObject({ doneToday: true, date: addDays(today, 1) });
  });
});
