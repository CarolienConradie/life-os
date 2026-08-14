import { createId, isLocalId, unresolvedCategoryLabel } from './id';

describe('createId', () => {
  it('returns a UUID v4 string', () => {
    const id = createId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it('uses a custom prefix when provided (ignored, returns UUID)', () => {
    const id = createId('task');
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it('generates unique values on successive calls', () => {
    const a = createId();
    const b = createId();
    expect(a).not.toBe(b);
  });
});

describe('isLocalId', () => {
  it('returns false for a client-generated id (indistinguishable from server)', () => {
    expect(isLocalId(createId())).toBe(false);
    expect(isLocalId(createId('task'))).toBe(false);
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

describe('unresolvedCategoryLabel', () => {
  it('hides a generated id behind a readable word', () => {
    expect(unresolvedCategoryLabel(createId())).toBe('Custom');
  });

  it('passes through a built-in category id unchanged', () => {
    expect(unresolvedCategoryLabel('learning')).toBe('learning');
  });
});
