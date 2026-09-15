import { signOutConfirmation } from './signOutConfirmation';

describe('signOutConfirmation', () => {
  it('is reassuring when everything has synced', () => {
    expect(signOutConfirmation(0)).toEqual({
      message: 'Everything is saved to your account. You can sign back in anytime.',
      confirmLabel: 'Sign out',
    });
  });

  it('says exactly what would be lost when changes have not synced', () => {
    expect(signOutConfirmation(1)).toEqual({
      message:
        '1 change hasn’t reached your account yet. Signing out deletes it from this device for good.',
      confirmLabel: 'Sign out and discard',
    });
    expect(signOutConfirmation(3).message).toContain('3 changes haven’t reached your account yet');
  });
});
