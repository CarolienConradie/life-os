import { freeGaps, freeMinutes, mergeIntervals } from './intervals';

describe('mergeIntervals', () => {
  it('merges overlapping and touching intervals', () => {
    expect(
      mergeIntervals([
        { start: 60, end: 120 },
        { start: 100, end: 150 },
        { start: 150, end: 180 },
        { start: 300, end: 360 },
      ]),
    ).toEqual([
      { start: 60, end: 180 },
      { start: 300, end: 360 },
    ]);
  });

  it('drops zero/negative-length intervals', () => {
    expect(mergeIntervals([{ start: 60, end: 60 }])).toEqual([]);
  });
});

describe('freeGaps', () => {
  it('returns the complement within the window', () => {
    const gaps = freeGaps([{ start: 600, end: 660 }], 540, 720);
    expect(gaps).toEqual([
      { start: 540, end: 600 },
      { start: 660, end: 720 },
    ]);
  });

  it('is the whole window when nothing is occupied', () => {
    expect(freeGaps([], 540, 720)).toEqual([{ start: 540, end: 720 }]);
  });

  it('clips occupied intervals to the window', () => {
    const gaps = freeGaps([{ start: 500, end: 620 }], 540, 720);
    expect(gaps).toEqual([{ start: 620, end: 720 }]);
  });

  it('returns nothing for an inverted window', () => {
    expect(freeGaps([], 720, 540)).toEqual([]);
  });
});

describe('freeMinutes', () => {
  it('sums the free gaps', () => {
    expect(freeMinutes([{ start: 600, end: 660 }], 540, 720)).toBe(120);
  });
});
