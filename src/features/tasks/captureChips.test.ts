import { TASK_CATEGORIES } from '@/constants/tasks';
import { parseQuickTask } from '@/utils';

import { captureChips } from './captureChips';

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

const chips = (line: string) =>
  captureChips(parseQuickTask(line, TASK_CATEGORIES), TASK_CATEGORIES).map((c) => c.label);

describe('captureChips', () => {
  it('shows every reading of a full line, in the order a task reads', () => {
    expect(chips('email Sam tomorrow 9am #work #q4 !high 30m')).toEqual([
      'Tomorrow',
      '9:00 AM',
      'Work',
      '#q4',
      'High priority',
      '30m',
    ]);
  });

  it('shows nothing for a plain line — nothing to undo', () => {
    expect(chips('call the plumber')).toEqual([]);
  });

  it('names a repeat by its days, and gives its start no chip of its own', () => {
    expect(chips('gym every mon, wed and fri @evening')).toEqual(['Evening', 'Mon, Wed, Fri']);
  });

  it('names a day ahead by its weekday', () => {
    expect(chips('bins on thursday')).toEqual(['Thursday']);
  });
});
