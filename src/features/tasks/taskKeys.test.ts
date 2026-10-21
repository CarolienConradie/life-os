import { rangeBetween, taskKeyAction } from './taskKeys';

describe('the Tasks tab’s keys', () => {
  it('moves and acts', () => {
    expect(taskKeyAction({ key: 'j' })).toBe('next');
    expect(taskKeyAction({ key: 'ArrowUp' })).toBe('prev');
    expect(taskKeyAction({ key: 'x' })).toBe('done');
    expect(taskKeyAction({ key: 'X' })).toBe('done');
    expect(taskKeyAction({ key: 'Enter' })).toBe('open');
    expect(taskKeyAction({ key: 't' })).toBe('planToday');
    expect(taskKeyAction({ key: 'Backspace' })).toBe('delete');
    expect(taskKeyAction({ key: '/' })).toBe('search');
    expect(taskKeyAction({ key: 'n' })).toBe('capture');
    expect(taskKeyAction({ key: 'q' })).toBeNull();
  });

  it('leaves a key with ⌘, Ctrl or Alt alone, and typing in a field', () => {
    expect(taskKeyAction({ key: 'x', metaKey: true })).toBeNull();
    expect(taskKeyAction({ key: 'k', ctrlKey: true })).toBeNull();
    expect(taskKeyAction({ key: 'x', altKey: true })).toBeNull();
    expect(taskKeyAction({ key: 'x', inField: true })).toBeNull();
    expect(taskKeyAction({ key: 'Escape', inField: true })).toBe('escape');
  });
});

describe('a shift-click’s range', () => {
  const ids = ['a', 'b', 'c', 'd'];
  it('runs either way, both ends included', () => {
    expect(rangeBetween(ids, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(rangeBetween(ids, 'd', 'b')).toEqual(['b', 'c', 'd']);
    expect(rangeBetween(ids, 'gone', 'c')).toEqual(['c']);
    expect(rangeBetween(ids, 'a', 'gone')).toEqual([]);
  });
});
