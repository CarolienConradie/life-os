import { createId, isLocalId } from './id';

describe('createId', () => {
  it('returns a string with the default prefix', () => {
    const id = createId();
    expect(id).toMatch(/^id_/);
  });

  it('uses a custom prefix when provided', () => {
    const id = createId('task');
    expect(id).toMatch(/^task_/);
  });

  it('generates unique values on successive calls', () => {
    const a = createId();
    const b = createId();
    expect(a).not.toBe(b);
  });

  it('includes a time component (alphanumeric after prefix)', () => {
    const id = createId();
    const suffix = id.slice(3);
    expect(suffix.length).toBeGreaterThanOrEqual(12);
  });
});

describe('isLocalId', () => {
  it('returns true for a client-generated id', () => {
    expect(isLocalId(createId())).toBe(true);
    expect(isLocalId(createId('task'))).toBe(true);
  });

  it('returns false for a UUID-style id', () => {
    expect(isLocalId('a1b2c3d4-e5f6-7890-abcd-ef1234567890')).toBe(false);
  });

  it('returns false for a plain string without underscore', () => {
    expect(isLocalId('plain')).toBe(false);
  });

  it('returns false for an empty string', () => {
    expect(isLocalId('')).toBe(false);
  });
});
