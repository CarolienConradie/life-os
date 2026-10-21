import { parseQuickTask } from './quickParse';

// Wednesday 21 October 2026: first days depend on today.
beforeAll(() => {
  jest.useFakeTimers({
    now: new Date('2026-10-21T10:00:00'),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});

describe('repeats only a rule can say (0067)', () => {
  it('reads every N days, weeks, months — "other" as two', () => {
    expect(parseQuickTask('water ferns every 3 days')).toMatchObject({
      title: 'water ferns',
      recurrence: 'daily',
      recurrenceRule: { freq: 'day', every: 3, start: '2026-10-21' },
      dueDate: '2026-10-21',
    });
    expect(parseQuickTask('stretch every other day').recurrenceRule).toMatchObject({
      freq: 'day',
      every: 2,
    });
    expect(parseQuickTask('invoice every 2 months').recurrenceRule).toMatchObject({
      freq: 'month',
      every: 2,
    });
  });

  it('leaves what a preset says as the preset', () => {
    expect(parseQuickTask('report every 2 weeks')).toMatchObject({ recurrence: 'biweekly' });
    expect(parseQuickTask('sync every other week')).toMatchObject({ recurrence: 'biweekly' });
    expect(parseQuickTask('report every 2 weeks').recurrenceRule).toBeUndefined();
  });

  it('reads the nth weekday, due on the first one to come', () => {
    expect(parseQuickTask('book club every 2nd tue')).toMatchObject({
      title: 'book club',
      recurrence: 'monthly',
      recurrenceRule: { freq: 'month', nth: 2, weekday: 2, start: '2026-11-10' },
      dueDate: '2026-11-10',
    });
    expect(parseQuickTask('team lunch the last friday of the month')).toMatchObject({
      title: 'team lunch',
      recurrenceRule: { nth: -1, weekday: 5 },
      dueDate: '2026-10-30',
    });
    expect(parseQuickTask('standup 2nd tuesday 9am')).toMatchObject({
      title: 'standup',
      dueTime: '09:00',
      dueDate: '2026-11-10',
    });
  });

  it('reads the last day of the month', () => {
    expect(parseQuickTask('pay rent last day of the month')).toMatchObject({
      title: 'pay rent',
      recurrenceRule: { freq: 'month', monthDay: -1 },
      dueDate: '2026-10-31',
    });
  });

  it('reads "every!" as counted from when it’s done', () => {
    expect(parseQuickTask('review every! 2 weeks')).toMatchObject({
      title: 'review',
      recurrence: 'biweekly',
      recurrenceRule: { freq: 'week', every: 2, fromDone: true },
    });
  });

  it('keeps a bare "last friday" out of it — that’s a day gone by', () => {
    expect(parseQuickTask('last friday call').recurrenceRule).toBeUndefined();
  });

  it('can be turned off, the words going back into the title', () => {
    const r = parseQuickTask('water ferns every 3 days', undefined, new Set(['recurrence']));
    expect(r.title).toBe('water ferns every 3 days');
    expect(r.recurrenceRule).toBeUndefined();
  });
});
