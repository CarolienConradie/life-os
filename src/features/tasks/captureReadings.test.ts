import { TASK_CATEGORIES } from '@/constants/tasks';
import { parseQuickTask } from '@/utils';

import { captureReadings } from './captureReadings';

// Monday 19 October 2026: "tomorrow" is Tuesday, whatever day the suite runs.
beforeAll(() => {
  jest.useFakeTimers({
    now: new Date('2026-10-19T10:00:00'),
    doNotFake: ['nextTick', 'setImmediate'],
  });
});
afterAll(() => {
  jest.useRealTimers();
});

const readings = (line: string) =>
  captureReadings(parseQuickTask(line, TASK_CATEGORIES), TASK_CATEGORIES);

describe('captureReadings', () => {
  it('shows every reading of a full line, in the order a task reads', () => {
    expect(readings('email Sam tomorrow 9am #work #q4 !high 30m')).toEqual([
      'Tomorrow',
      '9:00 AM',
      'Work',
      '#q4',
      'High priority',
      '30m',
    ]);
  });

  it('shows nothing for a plain line — nothing to undo', () => {
    expect(readings('call the plumber')).toEqual([]);
  });

  it('names a repeat by its days, and says no day for its start', () => {
    expect(readings('gym every mon, wed and fri @evening')).toEqual([
      'Evening',
      'Weekly on Mon, Wed, Fri',
    ]);
    expect(readings('bins every thursday')).toEqual(['Weekly on Thu']);
    expect(readings('stretch every day')).toEqual(['Daily']);
  });

  it('names a day ahead by its weekday', () => {
    expect(readings('bins on thursday')).toEqual(['Thursday']);
  });
});
