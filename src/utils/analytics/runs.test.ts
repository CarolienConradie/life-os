import { longestRun, runLengths, runsPhrase } from './runs';

describe('runLengths', () => {
  it('is empty for no days', () => {
    expect(runLengths([])).toEqual([]);
  });

  it('counts consecutive days as one run, longest first', () => {
    expect(
      runLengths(['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-10', '2026-09-11']),
    ).toEqual([3, 2]);
  });

  it('treats a gap of one day as a break', () => {
    expect(runLengths(['2026-09-01', '2026-09-03'])).toEqual([1, 1]);
  });

  it('does not count a repeated date twice', () => {
    // A date can arrive twice from a multiset of completions; a day is a day.
    expect(runLengths(['2026-09-01', '2026-09-01', '2026-09-02'])).toEqual([2]);
  });

  it('crosses a month boundary', () => {
    expect(runLengths(['2026-08-31', '2026-09-01'])).toEqual([2]);
  });

  it('reads an unsorted list the same as a sorted one', () => {
    expect(runLengths(['2026-09-03', '2026-09-01', '2026-09-02'])).toEqual([3]);
  });
});

describe('runsPhrase', () => {
  it('says nothing when every day stands alone', () => {
    // "3 single days" after a sentence that already said "3 times" is the same
    // fact twice.
    expect(runsPhrase(['2026-09-01', '2026-09-05'])).toBeNull();
    expect(runsPhrase(['2026-09-01'])).toBeNull();
    expect(runsPhrase([])).toBeNull();
  });

  it('names one run on its own', () => {
    expect(runsPhrase(['2026-09-01', '2026-09-02', '2026-09-03'])).toBe('one run of 3 days');
  });

  it('names a run and the singles around it', () => {
    expect(runsPhrase(['2026-09-01', '2026-09-02', '2026-09-06', '2026-09-09'])).toBe(
      'one run of 2 days and 2 single days',
    );
  });

  it('names several runs', () => {
    expect(
      runsPhrase([
        '2026-09-01',
        '2026-09-02',
        '2026-09-03',
        '2026-09-06',
        '2026-09-07',
        '2026-09-20',
      ]),
    ).toBe('2 runs of 3, 2 days and 1 single day');
  });
});

describe('longestRun', () => {
  it('is zero for no days', () => {
    expect(longestRun([])).toBe(0);
  });

  it('is the longest stretch, not the count', () => {
    expect(longestRun(['2026-09-01', '2026-09-02', '2026-09-09'])).toBe(2);
  });
});
