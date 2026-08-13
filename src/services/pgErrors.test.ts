import { isMissingRowError } from './pgErrors';

describe('isMissingRowError', () => {
  it('recognises the PostgREST single-object coercion failure', () => {
    expect(isMissingRowError(new Error('Cannot coerce the result to a single JSON object'))).toBe(
      true,
    );
    expect(isMissingRowError(new Error('PGRST116: no rows'))).toBe(true);
    expect(
      isMissingRowError(new Error('JSON object requested, multiple (or no) rows returned')),
    ).toBe(true);
  });

  it('does not swallow unrelated failures', () => {
    // These must keep bubbling — treating them as "row missing" would push a
    // full create for a row that exists, or mask a real schema problem.
    expect(isMissingRowError(new Error('violates not-null constraint'))).toBe(false);
    expect(isMissingRowError(new Error('violates check constraint'))).toBe(false);
    expect(isMissingRowError(new Error('network request failed'))).toBe(false);
    expect(isMissingRowError(undefined)).toBe(false);
    expect(isMissingRowError(null)).toBe(false);
  });
});
