import type { Task } from '@/types';

import { aboutLines, linkParts, occurrenceHistory } from './taskPageModel';

const TODAY = '2026-10-20';

/** An instant on a local day at a wall-clock hour. */
const at = (date: string, hour: number) => {
  const d = new Date(`${date}T00:00:00`);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

// Tuesday 20 October 2026: day headings depend on today.
beforeAll(() => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T10:00:00`),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});

const daily = (log: Task['completionLog']): Task =>
  ({
    id: 'd',
    userId: 'u',
    title: 'Language practice',
    category: 'learning',
    priority: 'none',
    recurrence: 'daily',
    dueDate: '2026-10-21',
    completed: false,
    completedAt: null,
    completionLog: log,
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-10-01T08:00:00.000Z',
  }) as Task;

describe('occurrenceHistory', () => {
  it('reads each day newest first, a late tick as late, a skip with its reason', () => {
    const h = occurrenceHistory(
      daily([
        { date: '2026-10-17', status: 'completed', completedAt: at('2026-10-17', 18) },
        { date: '2026-10-18', status: 'completed', completedAt: at('2026-10-19', 8) },
        { date: '2026-10-19', status: 'missed', completedAt: at('2026-10-20', 8) },
        {
          date: '2026-10-20',
          status: 'skipped',
          reason: 'no_time',
          note: 'Late night',
          completedAt: at('2026-10-20', 8),
        },
        // Decided ahead: not history yet.
        { date: '2026-10-23', status: 'skipped', completedAt: at('2026-10-20', 8) },
      ]),
      TODAY,
    );
    expect(h.lines.map((l) => [l.date, l.label])).toEqual([
      ['2026-10-20', 'Skipped · No time · “Late night”'],
      ['2026-10-19', 'Passed'],
      ['2026-10-18', 'Done 1 day late'],
      ['2026-10-17', 'Done'],
    ]);
    expect(h.summary).toBe('2 of 4 done · 1 skipped · 1 passed');
  });

  it('says nothing for a task with no history yet', () => {
    expect(occurrenceHistory(daily(undefined), TODAY)).toEqual({ lines: [], summary: '' });
  });
});

const oneOff = (over: Partial<Task> = {}): Task =>
  ({
    id: 'o',
    userId: 'u',
    title: 'Renew the car licence',
    category: 'personal',
    priority: 'none',
    recurrence: 'none',
    completed: false,
    completedAt: null,
    createdAt: at('2026-10-17', 9),
    updatedAt: at('2026-10-17', 9),
    ...over,
  }) as Task;

describe('aboutLines', () => {
  const texts = (t: Task) => aboutLines(t, TODAY).map((l) => l.text);

  it('says when a one-off was added, how late it is, and what was planned', () => {
    expect(
      texts(
        oneOff({
          dueDate: '2026-10-18',
          dueTime: '09:30',
          reminderEnabled: true,
          plannedOn: '2026-10-19',
          estimateMinutes: 90,
          tags: ['admin', 'car'],
        }),
      ),
    ).toEqual([
      'Added 3d ago',
      'Due Sunday, Oct 18 · 9:30 AM · 2d overdue',
      'Planned for Monday, Oct 19 — not done yet',
      'Reminder: at the time',
      'About 1h 30m',
      '#admin #car',
    ]);
  });

  it('calls a repeat’s due date its next one once today’s is settled', () => {
    expect(texts(daily([]))).toEqual(['Added Oct 1', 'Next one tomorrow', 'Repeats: Daily']);
    expect(texts({ ...daily([]), dueDate: TODAY })).toContain('Due today');
  });

  it('says when a one-off was done, and no longer when it was due', () => {
    expect(
      texts(
        oneOff({
          dueDate: '2026-10-22',
          plannedOn: TODAY,
          completed: true,
          completedAt: at(TODAY, 8),
        }),
      ),
    ).toEqual(['Added 3d ago', 'Done today']);
  });

  it('says a parked task is in Someday, with no reminder while it has no day', () => {
    expect(texts(oneOff({ someday: true, dueTime: 'morning', reminderEnabled: true }))).toEqual([
      'Added 3d ago',
      'In Someday',
    ]);
  });

  it('says each reminder, a part of the day’s at its start, and a snooze to come', () => {
    expect(
      aboutLines(
        oneOff({
          dueDate: '2026-10-21',
          dueTime: 'morning',
          reminderEnabled: true,
          reminders: [
            { kind: 'before', minutes: 0 },
            { kind: 'dayBefore', at: '18:00' },
            { kind: 'once', at: new Date('2026-10-20T19:00:00').toISOString() },
          ],
        }),
        TODAY,
        new Date('2026-10-20T10:00:00'),
      ).map((l) => l.text),
    ).toEqual([
      'Added 3d ago',
      'Due tomorrow · Morning',
      'Reminders: at the start of the morning (8:00 AM) · the day before at 6:00 PM',
      'Reminding you again today at 7:00 PM',
    ]);
  });
});

describe('linkParts', () => {
  it('splits out links, leaving a sentence’s punctuation outside them', () => {
    expect(linkParts('Playlist: https://example.com/mix. Then stretch.')).toEqual([
      { text: 'Playlist: ' },
      { text: 'https://example.com/mix', url: 'https://example.com/mix' },
      { text: '. Then stretch.' },
    ]);
  });

  it('opens http(s) only', () => {
    expect(linkParts('javascript:alert(1) and ftp://x')).toEqual([
      { text: 'javascript:alert(1) and ftp://x' },
    ]);
  });

  it('leaves plain text whole', () => {
    expect(linkParts('Bring the forms')).toEqual([{ text: 'Bring the forms' }]);
  });
});
