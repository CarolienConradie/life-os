jest.mock('@/services/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { ruleLabel } from '@/constants/tasks';
import { useTasksStore } from '@/store/tasksStore';
import type { RecurrenceRule, Task } from '@/types';

import { draftFromTask, monthOnOptions, presetDraft, ruleFromDraft } from './repeatDraft';

const TODAY = '2026-10-21';

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T10:00:00`),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});

const mk = (over: Partial<Task> = {}): Task =>
  ({
    id: 't',
    userId: 'local',
    title: 'Water the ferns',
    category: 'home',
    priority: 'none',
    recurrence: 'daily',
    dueDate: TODAY,
    completed: false,
    completedAt: null,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
    ...over,
  }) as Task;
const rule = (over: Partial<RecurrenceRule>): RecurrenceRule => ({
  freq: 'day',
  every: 3,
  start: '2026-10-15',
  ...over,
});
const stored = () => useTasksStore.getState().tasks[0]!;

describe('a rule in the store', () => {
  it('rolls on its own grid, every 3 days from its start', async () => {
    // Every 3 days from the 15th: the 18th done late, so today's is next.
    useTasksStore.setState({
      tasks: [mk({ dueDate: '2026-10-18', recurrenceRule: rule({}) })],
      loaded: true,
    });
    await useTasksStore.getState().toggle('t');
    expect(stored().completionLog?.map((e) => [e.date, e.status])).toEqual([
      ['2026-10-18', 'completed'],
    ]);
    expect(stored().dueDate).toBe(TODAY);
  });

  it('counts "every!" from the day it was done, with nothing missed between', async () => {
    useTasksStore.setState({
      tasks: [
        mk({
          recurrence: 'biweekly',
          dueDate: '2026-10-01',
          recurrenceRule: rule({ freq: 'week', every: 2, fromDone: true, start: '2026-10-01' }),
        }),
      ],
      loaded: true,
    });
    await useTasksStore.getState().toggle('t');
    expect(stored().completionLog?.map((e) => e.status)).toEqual(['completed']);
    expect(stored().dueDate).toBe('2026-11-04');
  });

  it('is done once it has ended, and open again when the last one is un-ticked', async () => {
    useTasksStore.setState({
      tasks: [
        mk({
          recurrenceRule: rule({ every: 1, start: '2026-10-20', count: 2 }),
          completionLog: [
            { date: '2026-10-20', status: 'completed', completedAt: '2026-10-20T08:00:00.000Z' },
          ],
        }),
      ],
      loaded: true,
    });
    await useTasksStore.getState().toggle('t');
    expect(stored().completed).toBe(true);
    expect(stored().dueDate).toBe(TODAY);
    await useTasksStore.getState().untickDay('t', TODAY);
    expect(stored().completed).toBe(false);
    expect(stored().dueDate).toBe(TODAY);
  });

  it('ends on its last day', async () => {
    useTasksStore.setState({
      tasks: [mk({ recurrenceRule: rule({ every: 7, start: TODAY, until: '2026-10-27' }) })],
      loaded: true,
    });
    await useTasksStore.getState().toggle('t');
    expect(stored().dueDate).toBe(TODAY);
    expect(stored().completed).toBe(true);
  });

  it('keeps a rule given on create, and none for a one-off', async () => {
    useTasksStore.setState({ tasks: [], loaded: true });
    const made = await useTasksStore.getState().add({
      title: 'Rent',
      category: 'finance',
      priority: 'none',
      recurrence: 'monthly',
      dueDate: '2026-10-31',
      recurrenceRule: rule({ freq: 'month', every: 1, monthDay: -1, start: '2026-10-31' }),
    });
    expect(made.recurrenceRule).toMatchObject({ monthDay: -1 });
    const once = await useTasksStore.getState().add({
      title: 'Once',
      category: 'personal',
      priority: 'none',
      recurrence: 'none',
      recurrenceRule: rule({}),
    });
    expect(once.recurrenceRule).toBeUndefined();
  });
});

describe('the form’s repeat draft', () => {
  it('opens a preset task on its preset chip, and a rule beyond one on Custom', () => {
    expect(draftFromTask(mk({ recurrence: 'weekly' }), TODAY).kind).toBe('weekly');
    expect(draftFromTask(mk({ recurrence: 'biweekly' }), TODAY)).toMatchObject({
      kind: 'custom',
      freq: 'week',
      every: 2,
    });
    expect(draftFromTask(mk({ recurrenceRule: rule({}) }), TODAY)).toMatchObject({
      kind: 'custom',
      freq: 'day',
      every: 3,
    });
    expect(draftFromTask(mk({ recurrence: 'none' }), TODAY).kind).toBe('none');
  });

  it('makes the rule the draft says, started on the due date', () => {
    expect(
      ruleFromDraft({ ...presetDraft('custom', TODAY), freq: 'day', every: 3 }, TODAY),
    ).toEqual({ freq: 'day', every: 3, start: TODAY });
    expect(
      ruleFromDraft(
        { ...presetDraft('custom', TODAY), freq: 'month', monthOn: 'nth', ends: 'count', count: 6 },
        TODAY,
      ),
    ).toEqual({ freq: 'month', every: 1, start: TODAY, nth: 3, weekday: 3, count: 6 });
    expect(ruleFromDraft(presetDraft('none', TODAY), TODAY)).toBeUndefined();
  });

  it('keeps the 31st while it’s due on a clamped 28th', () => {
    const task = mk({
      recurrence: 'monthly',
      dueDate: '2027-02-28',
      recurrenceRule: rule({ freq: 'month', every: 1, monthDay: 31, start: '2027-01-31' }),
    });
    const draft = draftFromTask(task, '2027-02-28');
    expect(ruleFromDraft(draft, '2027-02-28')?.monthDay).toBe(31);
    // Moved to the 15th, it's the 15th.
    expect(ruleFromDraft(draft, '2027-03-15')?.monthDay).toBeUndefined();
  });

  it('offers where in the month from the due date', () => {
    expect(monthOnOptions('2026-10-21').map((o) => o.label)).toEqual([
      'The 21st',
      'The 3rd Wednesday',
      'The last day',
    ]);
    expect(monthOnOptions('2026-10-30').map((o) => o.label)).toEqual([
      'The 30th',
      'The last Friday',
      'The last day',
    ]);
  });
});

describe('a rule in words', () => {
  it('says each kind plainly', () => {
    expect(ruleLabel(rule({ every: 1 }))).toBe('Daily');
    expect(ruleLabel(rule({}))).toBe('Every 3 days');
    expect(ruleLabel(rule({ freq: 'week', every: 1, weekdays: [1, 2, 3, 4, 5] }))).toBe('Weekdays');
    expect(ruleLabel(rule({ freq: 'week', every: 2, weekdays: [4, 2] }))).toBe(
      'Every 2 weeks on Tue, Thu',
    );
    expect(ruleLabel(rule({ freq: 'month', every: 1, nth: 2, weekday: 2 }))).toBe(
      'Monthly on the 2nd Tuesday',
    );
    expect(ruleLabel(rule({ freq: 'month', every: 1, monthDay: -1 }))).toBe(
      'Monthly on the last day',
    );
    expect(ruleLabel(rule({ freq: 'month', every: 3, start: '2026-10-22' }))).toBe(
      'Every 3 months on the 22nd',
    );
    expect(ruleLabel(rule({ freq: 'year', every: 1, start: '2026-10-14' }))).toBe(
      'Yearly on 14 October',
    );
    expect(ruleLabel(rule({ freq: 'week', every: 2, fromDone: true }))).toBe(
      '2 weeks after it’s done',
    );
    expect(ruleLabel(rule({ every: 1, fromDone: true, freq: 'month' }))).toBe(
      'A month after it’s done',
    );
  });

  it('says when it ends', () => {
    expect(ruleLabel(rule({ until: '2026-12-01' }))).toBe('Every 3 days · until 1 Dec');
    expect(ruleLabel(rule({ count: 10 }))).toBe('Every 3 days · 10 times');
  });
});
