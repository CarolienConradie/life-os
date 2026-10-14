import { focusKeyAction } from './focusKeys';

describe('focusKeyAction', () => {
  it('maps the keys focus mode answers', () => {
    expect(focusKeyAction({ key: ' ' })).toBe('done');
    expect(focusKeyAction({ key: 'Enter' })).toBe('done');
    expect(focusKeyAction({ key: 's' })).toBe('skip');
    expect(focusKeyAction({ key: 'P' })).toBe('pause');
    expect(focusKeyAction({ key: '+' })).toBe('more');
    expect(focusKeyAction({ key: '=' })).toBe('more');
    expect(focusKeyAction({ key: 'Escape' })).toBe('leave');
  });

  it('leaves alone a key with a modifier, so ⌘K still opens the palette', () => {
    expect(focusKeyAction({ key: 's', metaKey: true })).toBeNull();
    expect(focusKeyAction({ key: 'Enter', ctrlKey: true })).toBeNull();
  });

  it('lets Space and Enter press the button that has the keyboard', () => {
    expect(focusKeyAction({ key: ' ', onControl: true })).toBeNull();
    expect(focusKeyAction({ key: 'Enter', onControl: true })).toBeNull();
    expect(focusKeyAction({ key: 's', onControl: true })).toBe('skip');
  });

  it('leaves alone typing in a field, and keys it has no use for', () => {
    expect(focusKeyAction({ key: ' ', inField: true })).toBeNull();
    expect(focusKeyAction({ key: 'x' })).toBeNull();
  });
});
