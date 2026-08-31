/**
 * The overlap guard. Firing several cues in quick succession — ticking off a
 * handful of tasks — used to stack overlapping voices into a muddy chord.
 */
import { Platform } from 'react-native';

import { playCue, resetSoundChannel } from './sound';
import { webAudio } from './webAudio';

jest.mock('./webAudio', () => ({
  webAudio: {
    success: jest.fn(),
    tap: jest.fn(),
    release: jest.fn(),
    notify: jest.fn(),
    celebrate: jest.fn(),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  resetSoundChannel();
  Platform.OS = 'web';
});

afterEach(() => jest.useRealTimers());

describe('sound channel', () => {
  it('plays a cue when nothing is sounding', () => {
    expect(playCue('success')).toBe(true);
    expect(webAudio.success).toHaveBeenCalledTimes(1);
  });

  it('drops a cue that would overlap the one still playing', () => {
    expect(playCue('success')).toBe(true);
    expect(playCue('success')).toBe(false);
    expect(webAudio.success).toHaveBeenCalledTimes(1);
  });

  it('plays again once the previous cue has finished', () => {
    playCue('success'); // holds the channel for 320ms
    jest.advanceTimersByTime(321);
    expect(playCue('success')).toBe(true);
    expect(webAudio.success).toHaveBeenCalledTimes(2);
  });

  it('holds the channel for the full length of a long cue', () => {
    playCue('celebrate'); // 440ms
    jest.advanceTimersByTime(300);
    // A task ding must not land on top of a routine celebration.
    expect(playCue('success')).toBe(false);
    jest.advanceTimersByTime(141);
    expect(playCue('success')).toBe(true);
  });

  it('collapses a burst of completions to a single sound', () => {
    const played = Array.from({ length: 5 }, () => playCue('success'));
    expect(played.filter(Boolean)).toHaveLength(1);
  });
});
