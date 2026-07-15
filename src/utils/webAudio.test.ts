/**
 * @jest-environment jsdom
 */

let mockOscillator: any;
let mockGain: any;
let mockContext: any;

beforeEach(() => {
  mockOscillator = {
    type: '',
    frequency: { setValueAtTime: jest.fn() },
    connect: jest.fn(),
    start: jest.fn(),
    stop: jest.fn(),
  };
  mockGain = {
    gain: { setValueAtTime: jest.fn(), exponentialRampToValueAtTime: jest.fn() },
    connect: jest.fn(),
  };
  mockContext = {
    state: 'running',
    resume: jest.fn(),
    createOscillator: jest.fn(() => mockOscillator),
    createGain: jest.fn(() => mockGain),
    currentTime: 0,
  };
  (window as any).AudioContext = jest.fn(() => mockContext);
  (window as any).webkitAudioContext = undefined;
  jest.resetModules();
});

describe('webAudio', () => {
  it('exports an object with four sound methods', () => {
    const { webAudio } = require('./webAudio');
    expect(typeof webAudio.success).toBe('function');
    expect(typeof webAudio.tap).toBe('function');
    expect(typeof webAudio.notify).toBe('function');
    expect(typeof webAudio.celebrate).toBe('function');
  });

  it('success() creates oscillator and gain nodes', () => {
    const { webAudio } = require('./webAudio');
    webAudio.success();
    expect(mockContext.createOscillator).toHaveBeenCalled();
    expect(mockContext.createGain).toHaveBeenCalled();
    expect(mockOscillator.start).toHaveBeenCalled();
    expect(mockOscillator.stop).toHaveBeenCalled();
  });

  it('tap() calls createOscillator', () => {
    const { webAudio } = require('./webAudio');
    webAudio.tap();
    expect(mockContext.createOscillator).toHaveBeenCalled();
  });

  it('notify() calls createOscillator', () => {
    const { webAudio } = require('./webAudio');
    webAudio.notify();
    expect(mockContext.createOscillator).toHaveBeenCalled();
  });

  it('celebrate() calls createOscillator', () => {
    const { webAudio } = require('./webAudio');
    webAudio.celebrate();
    expect(mockContext.createOscillator).toHaveBeenCalled();
  });

  it('handles missing AudioContext gracefully', () => {
    (window as any).AudioContext = undefined;
    const { webAudio } = require('./webAudio');
    expect(() => webAudio.success()).not.toThrow();
    expect(() => webAudio.tap()).not.toThrow();
  });
});
