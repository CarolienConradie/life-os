import {
  crossedFiveMinutes,
  REPEAT_AFTER_MS,
  speakOnce,
  speechAvailable,
  stepAnnouncement,
} from './stepSpeech';

const MIN = 60_000;

describe('stepAnnouncement', () => {
  it('says the name in words, then the length', () => {
    expect(stepAnnouncement({ title: 'Shower + get ready', durationMinutes: 15 })).toBe(
      'Shower and get ready, 15 minutes',
    );
    expect(stepAnnouncement({ title: 'Stretch & movement', durationMinutes: 1 })).toBe(
      'Stretch and movement, 1 minute',
    );
  });

  it('leaves out an emoji, and the length when there is none', () => {
    expect(stepAnnouncement({ title: '🧘 Meditation' })).toBe('Meditation');
    expect(stepAnnouncement({ title: 'Read 🧘‍♀️ now' })).toBe('Read now');
  });
});

describe('crossedFiveMinutes', () => {
  it('fires as the countdown passes five minutes, seen live', () => {
    expect(crossedFiveMinutes(5 * MIN + 1000, 5 * MIN - 1000)).toBe(true);
  });

  it('stays quiet on a step that started under five, on the first reading, and once over', () => {
    expect(crossedFiveMinutes(4 * MIN, 3 * MIN)).toBe(false);
    expect(crossedFiveMinutes(null, 4 * MIN)).toBe(false);
    expect(crossedFiveMinutes(5 * MIN + 1000, -1000)).toBe(false);
  });
});

describe('speechAvailable', () => {
  it('is false where the browser has no speech', () => {
    expect(speechAvailable()).toBe(false);
  });
});

describe('speakOnce', () => {
  it('says a step once, not again a moment later — but again after a while', () => {
    expect(speakOnce('wake', 'Wake, 3 minutes', 1000)).toBe(true);
    expect(speakOnce('wake', 'Wake, 3 minutes', 2000)).toBe(false);
    expect(speakOnce('read', 'Read, 20 minutes', 2500)).toBe(true);
    expect(speakOnce('wake', 'Wake, 3 minutes', 2500 + REPEAT_AFTER_MS)).toBe(true);
  });
});
