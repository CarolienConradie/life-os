import { nudgeStepMinutes } from './stepMinutes';

describe('nudgeStepMinutes', () => {
  it('counts by the minute up to ten, so a short step can be made', () => {
    expect(nudgeStepMinutes(undefined, 1)).toBe(1);
    expect(nudgeStepMinutes(3, 1)).toBe(4);
    expect(nudgeStepMinutes(9, 1)).toBe(10);
  });

  it('counts by five past ten', () => {
    expect(nudgeStepMinutes(10, 1)).toBe(15);
    expect(nudgeStepMinutes(15, -1)).toBe(10);
    expect(nudgeStepMinutes(10, -1)).toBe(9);
  });

  it('round-trips: − then + puts a three-minute step back at three', () => {
    expect(nudgeStepMinutes(nudgeStepMinutes(3, -1), 1)).toBe(3);
  });

  it('moves a length between fives to the next five', () => {
    expect(nudgeStepMinutes(12, 1)).toBe(15);
    expect(nudgeStepMinutes(12, -1)).toBe(10);
  });

  it('reads one minute less than one as no length at all', () => {
    expect(nudgeStepMinutes(1, -1)).toBeUndefined();
    expect(nudgeStepMinutes(undefined, -1)).toBeUndefined();
  });
});
