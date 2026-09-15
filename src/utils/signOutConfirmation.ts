/**
 * What the sign-out dialog says, given how many changes have not synced.
 *
 * Signing out clears this device, including the outbox. With everything synced
 * that loses nothing, and "you can sign back in anytime" is true. With changes
 * still waiting it deletes them for good — the dialog used to say the same
 * reassuring sentence either way, which is the one thing it must not do.
 */
export function signOutConfirmation(unsynced: number): {
  message: string;
  confirmLabel: string;
} {
  if (unsynced <= 0) {
    return {
      message: 'Everything is saved to your account. You can sign back in anytime.',
      confirmLabel: 'Sign out',
    };
  }
  const subject = unsynced === 1 ? '1 change hasn’t' : `${unsynced} changes haven’t`;
  const object = unsynced === 1 ? 'it' : 'them';
  return {
    message: `${subject} reached your account yet. Signing out deletes ${object} from this device for good.`,
    confirmLabel: 'Sign out and discard',
  };
}
