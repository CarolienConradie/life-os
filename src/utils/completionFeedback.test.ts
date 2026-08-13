import { useSettingsStore } from '@/store/settingsStore';

import { fireCompletionFeedback } from './completionFeedback';
import { haptic } from './haptics';

jest.mock('./haptics', () => ({
  haptic: { success: jest.fn(), medium: jest.fn(), light: jest.fn(), select: jest.fn() },
}));

describe('fireCompletionFeedback', () => {
  beforeEach(() => jest.clearAllMocks());

  it('fires a haptic when haptics are on', async () => {
    useSettingsStore.setState({ hapticsEnabled: true });
    await fireCompletionFeedback('taskComplete');
    expect(haptic.success).toHaveBeenCalled();
  });

  it('stays silent when haptics are off', async () => {
    useSettingsStore.setState({ hapticsEnabled: false });
    await fireCompletionFeedback('taskComplete');
    expect(haptic.success).not.toHaveBeenCalled();
  });

  it('uses the heavier haptic for finishing a whole routine', async () => {
    useSettingsStore.setState({ hapticsEnabled: true });
    await fireCompletionFeedback('routineFinished');
    expect(haptic.medium).toHaveBeenCalled();
    expect(haptic.success).not.toHaveBeenCalled();
  });

  it('never throws — feedback must not break the mutation that triggered it', async () => {
    (haptic.success as jest.Mock).mockImplementationOnce(() => {
      throw new Error('no haptics here');
    });
    useSettingsStore.setState({ hapticsEnabled: true });
    await expect(fireCompletionFeedback('taskComplete')).resolves.toBeUndefined();
  });
});
