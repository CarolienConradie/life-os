import { milestoneCrossed, resetCelebrated, shouldCelebrate } from './milestones';

const daily = { cadence: 'daily' as const };
const weekly = { cadence: 'weekly' as const };

describe('milestoneCrossed', () => {
  it('names the mark a streak just reached', () => {
    expect(milestoneCrossed(daily, 6, 7)).toBe(7);
    expect(milestoneCrossed(daily, 65, 66)).toBe(66);
    expect(milestoneCrossed(daily, 99, 100)).toBe(100);
  });

  it('says nothing between marks, or when the streak did not grow past one', () => {
    expect(milestoneCrossed(daily, 7, 8)).toBeNull();
    expect(milestoneCrossed(daily, 7, 7)).toBeNull();
    expect(milestoneCrossed(daily, 8, 6)).toBeNull();
  });

  it('names the largest mark when a back-filled day jumps past two', () => {
    // Filling in the gap that joined two runs: 5 days became 31.
    expect(milestoneCrossed(daily, 5, 31)).toBe(30);
  });

  it('counts a weekly habit in weeks', () => {
    expect(milestoneCrossed(weekly, 3, 4)).toBe(4);
    expect(milestoneCrossed(weekly, 6, 7)).toBeNull();
  });
});

describe('shouldCelebrate', () => {
  beforeEach(resetCelebrated);

  it('celebrates a mark once a day, so untick-and-retick does not repeat it', () => {
    expect(shouldCelebrate('h1', 7, '2026-10-13')).toBe(true);
    expect(shouldCelebrate('h1', 7, '2026-10-13')).toBe(false);
  });

  it('celebrates the same mark again on a later run', () => {
    expect(shouldCelebrate('h1', 7, '2026-10-13')).toBe(true);
    expect(shouldCelebrate('h1', 7, '2026-11-02')).toBe(true);
  });

  it('keeps habits and marks apart', () => {
    expect(shouldCelebrate('h1', 7, '2026-10-13')).toBe(true);
    expect(shouldCelebrate('h2', 7, '2026-10-13')).toBe(true);
    expect(shouldCelebrate('h1', 30, '2026-10-13')).toBe(true);
  });
});
