import { isConnectivityError, isDuplicateKeyError, isMissingRowError } from './pgErrors';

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

describe('isDuplicateKeyError', () => {
  it('recognises a primary-key collision', () => {
    expect(
      isDuplicateKeyError(new Error('duplicate key value violates unique constraint "tasks_pkey"')),
    ).toBe(true);
    expect(isDuplicateKeyError(new Error('23505'))).toBe(true);
  });

  it('does not match other constraint failures', () => {
    // A not-null or check violation is a real problem and must keep failing.
    expect(isDuplicateKeyError(new Error('violates not-null constraint'))).toBe(false);
    expect(isDuplicateKeyError(new Error('violates check constraint'))).toBe(false);
    expect(isDuplicateKeyError(undefined)).toBe(false);
  });
});

describe('isConnectivityError', () => {
  it('recognises a lost connection on every platform the app runs on', () => {
    expect(isConnectivityError(new TypeError('Network request failed'))).toBe(true); // React Native
    expect(isConnectivityError(new Error('TypeError: Failed to fetch'))).toBe(true); // Chrome
    expect(isConnectivityError(new Error('Load failed'))).toBe(true); // Safari
    expect(isConnectivityError(new Error('NetworkError when attempting to fetch resource.'))).toBe(
      true,
    ); // Firefox
    expect(isConnectivityError(new Error('fetch failed'))).toBe(true); // Node / undici
    expect(isConnectivityError(new Error('The request timed out'))).toBe(true);
    expect(isConnectivityError({ name: 'AuthRetryableFetchError', message: '' })).toBe(true);
    expect(isConnectivityError('Network request failed')).toBe(true);
  });

  it('does not excuse a failure the server actually returned', () => {
    // These are the ones retrying cannot fix, so they must still count.
    expect(
      isConnectivityError(new Error('null value in column "title" violates not-null constraint')),
    ).toBe(false);
    expect(isConnectivityError(new Error('new row violates row-level security policy'))).toBe(
      false,
    );
    expect(isConnectivityError(new Error('JWT expired'))).toBe(false);
    expect(isConnectivityError(undefined)).toBe(false);
    expect(isConnectivityError(null)).toBe(false);
  });
});
