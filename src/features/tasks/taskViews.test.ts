import type { Task } from '@/types';
import { bucketTasksForDay } from '@/utils';
import { addDays, todayISO } from '@/utils/date';

import {
  buildSections,
  makeComparator,
  searchSections,
  searchTerm,
  type SectionItem,
} from './taskViews';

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
    // Ticked ahead today: tomorrow's occurrence was the one owed, so the
    // series has rolled on to next week's.
    mk({
      id: 'doneAhead',
      recurrence: 'weekly',
      dueDate: addDays(today, 8),
      completionLog: [{ date: addDays(today, 1), status: 'completed', completedAt: now }],
    }),
    // Tomorrow decided early while today's is still owed: today is open on
    // both, not done — nothing was done for today.
    mk({
      id: 'decidedAhead',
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
    expect(ids('today')).toContain('decidedAhead');
  });

  it('marks a repeating task’s done row as today’s, so a tap un-ticks the day', () => {
    const done = buildSections(tasks, 'today', 'all', 'due').find((s) => s.key === 'done')!;
    const ahead = done.data.find((i) => 'task' in i && i.task.id === 'doneAhead');
    expect(ahead).toMatchObject({ doneToday: true, date: addDays(today, 1) });
  });
});

describe('a row reads as its occurrence does', () => {
  const TODAY = '2026-10-19';
  // buildSections reads the real clock for today.
  beforeAll(() => {
    jest.useFakeTimers({
      now: new Date(`${TODAY}T10:00:00`),
      doNotFake: ['nextTick', 'setImmediate'],
    });
  });
  afterAll(() => {
    jest.useRealTimers();
  });

  it('shows today’s override on the Tasks tab, as the Today card does', () => {
    const gym = mk({
      id: 'gym',
      title: 'Gym',
      recurrence: 'daily',
      dueDate: TODAY,
      dueTime: '07:00',
      overrides: { [TODAY]: { title: 'Gym (moved)', dueTime: '18:00' } },
    });
    const row = buildSections([gym], 'today', 'all', 'due').find((s) => s.key === 'today')!
      .data[0] as Task;
    expect([row.title, row.dueTime]).toEqual(['Gym (moved)', '18:00']);
  });

  it('shows a daily repeat once in Upcoming, plus the days that differ', () => {
    const daily = mk({
      id: 'lang',
      recurrence: 'daily',
      dueDate: TODAY,
      overrides: { '2026-10-24': { title: 'Language practice (Saturday)' } },
    });
    const weekly = mk({ id: 'plan', recurrence: 'weekly', dueDate: TODAY });
    const rows = buildSections([daily, weekly], 'upcoming', 'all', 'due').flatMap((s) =>
      s.data.map((i) => ('task' in i ? `${i.task.id} ${i.date}` : i.id)),
    );
    expect(rows.filter((r) => r.startsWith('lang'))).toEqual([
      'lang 2026-10-20',
      'lang 2026-10-24',
    ]);
    // Weekly and slower still show every occurrence in the window.
    expect(rows.filter((r) => r.startsWith('plan'))).toHaveLength(6);
  });

  it('keeps a day decided ahead on its own day in Upcoming, settled', () => {
    const daily = mk({
      id: 'lang',
      recurrence: 'daily',
      dueDate: TODAY,
      completionLog: [
        { date: '2026-10-22', status: 'completed', completedAt: `${TODAY}T08:00:00.000Z` },
      ],
    });
    const thursday = buildSections([daily], 'upcoming', 'all', 'due').find(
      (s) => s.key === '2026-10-22',
    );
    expect(thursday?.data).toEqual([
      expect.objectContaining({
        date: '2026-10-22',
        log: expect.objectContaining({ status: 'completed' }),
      }),
    ]);
  });

  it('lists Upcoming’s days in date order, whatever the sort', () => {
    // Due Friday but planned Wednesday: sorted by due date it comes after a
    // Thursday task, and its day used to follow Thursday's too.
    const planned = mk({ id: 'planned', dueDate: '2026-10-23', plannedOn: '2026-10-21' });
    const thursday = mk({ id: 'thu', dueDate: '2026-10-22', priority: 'high' });
    const friday = mk({ id: 'fri', dueDate: '2026-10-23', priority: 'low' });
    for (const sort of ['due', 'priority'] as const) {
      const days = buildSections([friday, planned, thursday], 'upcoming', 'all', sort).map(
        (s) => s.key,
      );
      expect(days).toEqual(['2026-10-21', '2026-10-22', '2026-10-23']);
    }
  });
});

describe('searchSections', () => {
  const idOf = (item: SectionItem) => ('task' in item ? item.task.id : item.id);
  const found = (typed: string, tasks: Task[]) =>
    searchSections(tasks, searchTerm(typed), 'due').flatMap((s) => s.data.map(idOf));
  const tomorrow = addDays(todayISO(), 1);

  it('finds a task whatever day, list or tab it is in', () => {
    const tasks = [
      mk({ id: 'tomorrow', title: 'Call Sam', dueDate: tomorrow }),
      mk({ id: 'undated', title: 'Gift for Sam', category: 'home' }),
      mk({ id: 'parked', title: 'Visit Sam', someday: true }),
      mk({ id: 'other', title: 'Groceries', dueDate: tomorrow }),
    ];
    expect(found('sam', tasks).sort()).toEqual(['parked', 'tomorrow', 'undated']);
  });

  it('puts the finished ones last, newest first, and says how many it left out', () => {
    const done = Array.from({ length: 32 }, (_, i) =>
      mk({
        id: `d${i}`,
        title: 'Groceries',
        completed: true,
        completedAt: `2026-01-${String((i % 28) + 1).padStart(2, '0')}T0${Math.floor(i / 28)}:00:00Z`,
      }),
    );
    const sections = searchSections(
      [...done, mk({ id: 'open', title: 'Groceries' })],
      'groceries',
      'due',
    );
    const last = sections.at(-1)!;
    expect(last.title).toBe('Done');
    expect(last.subtitle).toBe('30 of 32');
    expect(idOf(last.data[0]!)).toBe('d27');
    expect(sections[0]!.data.map(idOf)).toEqual(['open']);
  });

  it('looks in notes and tags too, with or without the #', () => {
    const tasks = [
      mk({ id: 'note', title: 'Bank', description: 'Ask about the card' }),
      mk({ id: 'tag', title: 'Paint', tags: ['kitchen'] }),
    ];
    expect(found('card', tasks)).toEqual(['note']);
    expect(found('#kitchen', tasks)).toEqual(['tag']);
    expect(found('nothing like it', tasks)).toEqual([]);
  });
});
