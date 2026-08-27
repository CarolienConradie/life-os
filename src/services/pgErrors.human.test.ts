/**
 * The sync indicator used to surface the raw driver string. These pin the
 * plain-language replacements, and in particular that every branch reassures
 * the user their data is not lost — a local-first app's failure mode is
 * "not sent yet", never "gone".
 */
import { describeSyncError } from './pgErrors';

describe('describeSyncError', () => {
  it('names the network as the cause when the request never left', () => {
    expect(describeSyncError(new Error('TypeError: Failed to fetch'))).toMatch(/no connection/i);
    expect(describeSyncError(new Error('Network request failed'))).toMatch(/no connection/i);
  });

  it('distinguishes a slow server from a missing one', () => {
    expect(describeSyncError(new Error('ETIMEDOUT'))).toMatch(/took too long/i);
    expect(describeSyncError(new Error('503 Service Unavailable'))).toMatch(/unavailable/i);
  });

  it('tells the user to sign in again when the token is stale', () => {
    expect(describeSyncError(new Error('JWT expired'))).toMatch(/sign in again/i);
    expect(describeSyncError(new Error('401 Unauthorized'))).toMatch(/sign in again/i);
  });

  it('explains a permission failure without blaming the user', () => {
    expect(describeSyncError(new Error('42501: row-level security'))).toMatch(/permission/i);
  });

  it('falls back to something actionable for an unrecognised error', () => {
    const msg = describeSyncError(new Error('PGRST116 cannot coerce the result'));
    expect(msg).toMatch(/try again/i);
    // The point of the exercise: no driver jargon reaches the user.
    expect(msg).not.toMatch(/PGRST|coerce|JSON/i);
  });

  it('survives a non-Error being thrown', () => {
    expect(describeSyncError(undefined)).toMatch(/couldn’t sync/i);
    expect(describeSyncError('some string')).toMatch(/couldn’t sync/i);
  });

  it('never suggests data was lost', () => {
    const all = [
      new Error('Failed to fetch'),
      new Error('ETIMEDOUT'),
      new Error('JWT expired'),
      new Error('42501'),
      new Error('503'),
      new Error('something else'),
    ].map(describeSyncError);
    for (const m of all) expect(m).not.toMatch(/lost|deleted|discarded|failed to save/i);
  });
});
