import { describeMood, faceFor } from './mood';
import { QUICK_MOODS } from './wellness';

describe('QUICK_MOODS identity', () => {
  it('gives every card a unique emotion, so selecting one cannot select another', () => {
    const emotions = QUICK_MOODS.map((m) => m.emotion);
    expect(new Set(emotions).size).toBe(QUICK_MOODS.length);
  });

  it('deliberately allows two cards to share a 1-5 value', () => {
    // Tired and Anxious are both "low" but are not the same feeling. This is
    // why the mood number must never be used as an identity.
    const moods = QUICK_MOODS.map((m) => m.mood);
    expect(new Set(moods).size).toBeLessThan(QUICK_MOODS.length);
  });
});

describe('describeMood', () => {
  it('names the emotion rather than the scale word', () => {
    expect(describeMood({ mood: 2, emotions: ['tired'], emotionLevels: { tired: 3 } })).toBe(
      'tired',
    );
    expect(describeMood({ mood: 2, emotions: ['anxious'], emotionLevels: { anxious: 3 } })).toBe(
      'anxious',
    );
  });

  it('distinguishes two moods that share a 1-5 value', () => {
    const tired = describeMood({ mood: 2, emotions: ['tired'] });
    const anxious = describeMood({ mood: 2, emotions: ['anxious'] });
    expect(tired).not.toBe(anxious);
    // The old behaviour collapsed both to the scale word.
    expect(faceFor(2).label.toLowerCase()).toBe('low');
  });

  it('leads with the strongest emotion and joins a pair', () => {
    expect(
      describeMood({
        mood: 2,
        emotions: ['tired', 'anxious'],
        emotionLevels: { tired: 2, anxious: 5 },
      }),
    ).toBe('anxious and tired');
  });

  it('falls back to the scale word when nothing was tagged', () => {
    expect(describeMood({ mood: 2, emotions: [] })).toBe('low');
  });
});
