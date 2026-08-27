import type { HabitCompletion, RoutineStepEvent } from '@/types';

import {
  completionTimesOn,
  logCompletion,
  logStepEvent,
  logStepEvents,
  stepEventsOn,
  unlogCompletion,
  unlogStepEvent,
} from './completionLog';

const D1 = '2026-08-26';
const D2 = '2026-08-27';
const at = (hhmm: string, date = D2) => `${date}T${hhmm}:00.000Z`;

describe('habit completion times', () => {
  it('appends one entry per completion, so a multi-count day keeps all of them', () => {
    // `completedDates` is a multiset — an 8×/day habit records eight separate
    // observations, and each one is a real moment in the day.
    let log = logCompletion(undefined, D2, at('06:40'));
    log = logCompletion(log, D2, at('13:05'));
    expect(completionTimesOn(log, D2).map((c) => c.at)).toEqual([at('06:40'), at('13:05')]);
  });

  it('removes only the most recent entry for the day', () => {
    let log = logCompletion(undefined, D2, at('06:40'));
    log = logCompletion(log, D2, at('13:05'));
    log = logCompletion(log, D1, at('07:00', D1));

    const after = unlogCompletion(log, D2);
    expect(completionTimesOn(after, D2).map((c) => c.at)).toEqual([at('06:40')]);
    expect(completionTimesOn(after, D1)).toHaveLength(1);
  });

  it('is a no-op when the day has no logged time', () => {
    // Undoing a completion that predates the log must not delete someone
    // else's entry as a consolation prize.
    const log: HabitCompletion[] = [{ date: D1, at: at('07:00', D1) }];
    expect(unlogCompletion(log, D2)).toEqual(log);
  });

  it('reports nothing for a day whose completions predate the log', () => {
    // The habit *was* done that day — `completedDates` says so. The time is
    // simply unknown, and an unknown time must not become a plotted point.
    expect(completionTimesOn([], D1)).toEqual([]);
    expect(completionTimesOn(undefined, D1)).toEqual([]);
  });
});

describe('routine step outcomes', () => {
  it('keeps one entry per step per day, replacing a changed decision', () => {
    // Completed → skipped → completed is one person changing their mind, not
    // three separate observations of the step.
    let log = logStepEvent(undefined, { stepId: 's1', status: 'completed' }, D2, at('06:41'));
    log = logStepEvent(log, { stepId: 's1', status: 'skipped' }, D2, at('06:42'));

    expect(stepEventsOn(log, D2)).toEqual<RoutineStepEvent[]>([
      { date: D2, stepId: 's1', status: 'skipped', at: at('06:42') },
    ]);
  });

  it('records the same step on different days separately', () => {
    let log = logStepEvent(undefined, { stepId: 's1', status: 'completed' }, D1, at('07:00', D1));
    log = logStepEvent(log, { stepId: 's1', status: 'skipped' }, D2, at('06:42'));

    expect(stepEventsOn(log, D1)).toHaveLength(1);
    expect(stepEventsOn(log, D2)[0]!.status).toBe('skipped');
  });

  it('un-ticking clears the entry rather than recording a skip', () => {
    // A cleared step is an absence. Writing it down as "skipped" would turn a
    // correction into a recorded decision, which is the distinction the whole
    // skip/miss design rests on.
    const log = logStepEvent(undefined, { stepId: 's1', status: 'completed' }, D2, at('06:41'));
    expect(unlogStepEvent(log, 's1', D2)).toEqual([]);
  });

  it('applies a batch of outcomes in one pass', () => {
    const log = logStepEvents(
      undefined,
      [
        { stepId: 's2', status: 'skipped' },
        { stepId: 's3', status: 'skipped' },
      ],
      D2,
      at('06:45'),
    );
    expect(stepEventsOn(log, D2).map((e) => e.stepId)).toEqual(['s2', 's3']);
  });

  it('a batch replaces an earlier decision on the same step', () => {
    const first = logStepEvent(undefined, { stepId: 's2', status: 'completed' }, D2, at('06:41'));
    const after = logStepEvents(first, [{ stepId: 's2', status: 'skipped' }], D2, at('06:45'));
    expect(stepEventsOn(after, D2)).toHaveLength(1);
    expect(stepEventsOn(after, D2)[0]!.status).toBe('skipped');
  });
});
