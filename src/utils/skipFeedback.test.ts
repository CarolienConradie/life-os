/**
 * Skipping used to be the one interaction with no feedback at all — the row
 * simply vanished. These pin the "set aside" acknowledgement so it can't be
 * quietly dropped again, and keep it distinct from the completion one.
 */
import { Platform } from 'react-native';

import { useSettingsStore } from '@/store/settingsStore';

import { fireCompletionFeedback } from './completionFeedback';
import { haptic } from './haptics';
import { resetSoundChannel } from './sound';
import { webAudio } from './webAudio';

jest.mock('./haptics', () => ({
  haptic: { light: jest.fn(), medium: jest.fn(), success: jest.fn(), warning: jest.fn() },
}));
jest.mock('./webAudio', () => ({
  webAudio: {
    success: jest.fn(),
    tap: jest.fn(),
    release: jest.fn(),
    notify: jest.fn(),
    celebrate: jest.fn(),
  },
}));

const original = { ...useSettingsStore.getState() };

beforeEach(() => {
  jest.clearAllMocks();
  // These cases fire cues milliseconds apart, which the overlap guard would
  // otherwise (correctly) swallow. They are about *which* cue is chosen, so
  // the channel starts free each time.
  resetSoundChannel();
  Platform.OS = 'web';
  useSettingsStore.setState({
    hapticsEnabled: true,
    feedback: { ...original.feedback, sounds: true },
  });
});

describe('skip feedback', () => {
  it('taps lightly rather than firing the success pattern', async () => {
    await fireCompletionFeedback('skipped');
    expect(haptic.light).toHaveBeenCalled();
    expect(haptic.success).not.toHaveBeenCalled();
  });

  it('plays the descending release tone, not the completion chime', async () => {
    await fireCompletionFeedback('skipped');
    expect(webAudio.release).toHaveBeenCalled();
    expect(webAudio.success).not.toHaveBeenCalled();
  });

  it('still celebrates a completion differently', async () => {
    await fireCompletionFeedback('taskComplete');
    expect(haptic.success).toHaveBeenCalled();
    expect(webAudio.success).toHaveBeenCalled();
    expect(webAudio.release).not.toHaveBeenCalled();
  });

  it('respects the sounds preference', async () => {
    useSettingsStore.setState({ feedback: { ...original.feedback, sounds: false } });
    await fireCompletionFeedback('skipped');
    expect(webAudio.release).not.toHaveBeenCalled();
    // The haptic is a separate preference and still fires.
    expect(haptic.light).toHaveBeenCalled();
  });

  it('respects the haptics preference', async () => {
    useSettingsStore.setState({ hapticsEnabled: false });
    await fireCompletionFeedback('skipped');
    expect(haptic.light).not.toHaveBeenCalled();
  });

  it('stays silent off web, where there is no audio backend', async () => {
    Platform.OS = 'ios';
    await fireCompletionFeedback('skipped');
    expect(webAudio.release).not.toHaveBeenCalled();
    expect(haptic.light).toHaveBeenCalled();
  });
});
