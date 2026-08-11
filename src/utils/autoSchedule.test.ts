import { autoSchedule, freeGaps, freeMinutes, mergeIntervals } from './autoSchedule';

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

describe('autoSchedule', () => {
  it('places items first-fit and consumes the gap', () => {
    // Free: 540–600 and 660–780. Two 30m items → both into the first gap.
    const placements = autoSchedule(
      [
        { id: 'a', durationMinutes: 30 },
        { id: 'b', durationMinutes: 30 },
      ],
      [{ start: 600, end: 660 }],
      540,
      780,
    );
    expect(placements).toEqual([
      { id: 'a', startMinutes: 540 },
      { id: 'b', startMinutes: 570 },
    ]);
  });

  it('spills into the next gap when the first is full', () => {
    // First gap 540–600 holds one 60m item; second 60m item goes to 660.
    const placements = autoSchedule(
      [
        { id: 'a', durationMinutes: 60 },
        { id: 'b', durationMinutes: 60 },
      ],
      [{ start: 600, end: 660 }],
      540,
      780,
    );
    expect(placements).toEqual([
      { id: 'a', startMinutes: 540 },
      { id: 'b', startMinutes: 660 },
    ]);
  });

  it('omits an item that fits nowhere', () => {
    const placements = autoSchedule(
      [{ id: 'big', durationMinutes: 240 }],
      [],
      540,
      600, // only 60m free
    );
    expect(placements).toEqual([]);
  });

  it('respects the given priority order of items', () => {
    const placements = autoSchedule(
      [
        { id: 'first', durationMinutes: 60 },
        { id: 'second', durationMinutes: 30 },
      ],
      [],
      540,
      600, // only room for one 60m OR the 30m if first
    );
    expect(placements).toEqual([{ id: 'first', startMinutes: 540 }]);
  });
});
