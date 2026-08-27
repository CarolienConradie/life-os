import { EVIDENCE_GATES, finding, gateFor, waitingLabel } from './gate';

describe('the evidence gate', () => {
  it('never builds a claim below threshold', () => {
    // The point of the thunk: an unsupported sentence must be unreachable, not
    // merely unshown. If this ever calls through, a below-threshold claim
    // exists in memory and one careless render puts it on screen.
    const statement = jest.fn(() => 'your mood is lowest on Tuesdays');
    const f = finding({ id: 'x', title: 'Weekday', n: 2, gate: 'weekdayClaim', statement });

    expect(statement).not.toHaveBeenCalled();
    expect(f.statement).toBeNull();
    expect(f.ready).toBe(false);
  });

  it('builds the claim once the sample is there', () => {
    const f = finding({
      id: 'x',
      title: 'Weekday',
      n: EVIDENCE_GATES.weekdayClaim,
      gate: 'weekdayClaim',
      statement: () => 'lowest on Tuesdays',
      detail: () => '5.4 vs 6.8',
    });

    expect(f.ready).toBe(true);
    expect(f.statement).toBe('lowest on Tuesdays');
    expect(f.detail).toBe('5.4 vs 6.8');
    expect(f.shortfall).toBe(0);
  });

  it('reports the shortfall rather than hiding the finding', () => {
    // A finding that is not ready is itself information about the dataset —
    // "this is coming, and here is how far off it is".
    const f = finding({
      id: 'x',
      title: 'Task latency',
      n: 12,
      gate: 'taskLatency',
      unit: 'tasks',
      statement: () => 'unreachable',
    });

    expect(f.shortfall).toBe(3);
    expect(waitingLabel(f)).toBe('needs 3 more tasks');
  });

  it('says "1 more day", not "1 more days"', () => {
    const f = finding({
      id: 'x',
      title: 'Mean',
      n: EVIDENCE_GATES.mean - 1,
      gate: 'mean',
      unit: 'days',
      statement: () => 'unreachable',
    });

    expect(waitingLabel(f)).toBe('needs 1 more day');
  });

  it('accepts a literal threshold as well as a named one', () => {
    expect(gateFor(7)).toBe(7);
    expect(gateFor('spread')).toBe(EVIDENCE_GATES.spread);
  });

  it('holds spread to a higher bar than a mean, and quartiles higher still', () => {
    // Ordering is the substantive claim in the table: describing where a series
    // sits needs less evidence than describing how much it moves.
    expect(EVIDENCE_GATES.mean).toBeLessThan(EVIDENCE_GATES.spread);
    expect(EVIDENCE_GATES.spread).toBeLessThan(EVIDENCE_GATES.quartiles);
  });

  it('holds a named peak to a higher bar than drawing the curve', () => {
    expect(EVIDENCE_GATES.timeOfDayBucket).toBeLessThan(EVIDENCE_GATES.timeOfDayClaim);
    expect(EVIDENCE_GATES.weekdayProfile).toBeLessThan(EVIDENCE_GATES.weekdayClaim);
  });
});
