import { ruleLabel } from '@/constants/tasks';
import { parseQuickTask, ruleOf } from '@/utils';

import { ruleFromDraft } from './repeatDraft';
import { keepAsTyped, readTypedDay } from './typedDay';

// Monday 19 October 2026.
const TODAY = '2026-10-19';
beforeAll(() => {
  jest.useFakeTimers({ now: new Date(`${TODAY}T10:00:00`) });
});
afterAll(() => {
  jest.useRealTimers();
});

const NONE: ReadonlySet<string> = new Set();
const read = (title: string, due: string | undefined = TODAY, kept = NONE) =>
  readTypedDay(title, kept, due);

describe('a day typed in the title', () => {
  it.each([
    ['dentist tomorrow 9am', 'dentist', '2026-10-20', '09:00'],
    ['call Sam on friday', 'call Sam', '2026-10-23', undefined],
    ['pay rent 1 nov', 'pay rent', '2026-11-01', undefined],
    ['read this evening', 'read', TODAY, 'evening'],
    ['stretch 7:30am', 'stretch', undefined, '07:30'],
  ])('reads %s', (typed, title, due, time) => {
    expect(read(typed)).toMatchObject({ title, due, time });
  });

  it.each(['Water the plants', 'Friday', 'tomorrow 9am', '', "Read Friday's paper"])(
    'reads nothing in "%s"',
    (typed) => {
      expect(read(typed)).toBeNull();
    },
  );

  it('leaves what has its own control as typed', () => {
    expect(read('swim 30m #health !high tomorrow')?.title).toBe('swim 30m #health !high');
    expect(read('swim 30m #health !high')).toBeNull();
  });

  // The two places a repeat can be typed must agree on what it means.
  it.each([
    'every day',
    'weekdays',
    'every week',
    'every other week',
    'every month',
    'every quarter',
    'every year',
    'every monday',
    'every mon, wed and fri',
    'every other tue',
    'every 3 days',
    'every! 2 weeks',
    '2nd tuesday',
    'last friday of the month',
    'last day of the month',
  ])('makes the repeat quick find makes of "%s"', (words) => {
    const palette = parseQuickTask(`bins ${words}`);
    const dueDate = palette.dueDate ?? TODAY;
    const form = read(`bins ${words}`)!;
    expect(form).toMatchObject({ title: 'bins', due: dueDate });
    expect(ruleLabel(ruleFromDraft(form.repeat!, form.due!)!)).toBe(
      ruleLabel(ruleOf({ ...palette, recurrence: palette.recurrence!, dueDate })!),
    );
  });

  it('starts a repeat from the day picked, when it names none', () => {
    expect(read('water ferns every 3 days', '2026-10-21')?.due).toBe('2026-10-21');
    expect(read('bins every monday', '2026-10-28')?.due).toBe('2026-11-02');
    expect(read('bins every monday from tomorrow', '2026-10-28')?.due).toBe('2026-10-20');
  });
});

describe('words kept in the title', () => {
  it('reads nothing in a title kept as typed', () => {
    for (const title of ['Monday review', 'call Friday Agency tomorrow 9am', 'bins every monday']) {
      expect(read(title, TODAY, keepAsTyped(title, NONE))).toBeNull();
    }
  });

  it('still reads a day typed after them', () => {
    const kept = keepAsTyped('Monday review', NONE);
    expect(read('Monday review tomorrow', TODAY, kept)).toMatchObject({
      title: 'Monday review',
      due: '2026-10-20',
    });
  });
});
