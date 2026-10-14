import { reminderLink } from './reminderLink';

describe('reminderLink', () => {
  it('reads back the routine a reminder was made for', () => {
    expect(reminderLink('https://carolien-lifeos.vercel.app/?routine=8f1c-2a')).toEqual({
      kind: 'routine',
      routineId: '8f1c-2a',
    });
  });

  it('survives an id that needed escaping', () => {
    expect(reminderLink(`/?routine=${encodeURIComponent('a b&c')}`)).toEqual({
      kind: 'routine',
      routineId: 'a b&c',
    });
  });

  it('is nothing for Today, an empty id or a broken escape', () => {
    expect(reminderLink('https://carolien-lifeos.vercel.app/')).toBeNull();
    expect(reminderLink('/?routine=')).toBeNull();
    expect(reminderLink('/?routine=%E0%A4%A')).toBeNull();
  });
});
