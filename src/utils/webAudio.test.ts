/**
 * @jest-environment jsdom
 */

interface WebAudioWindow {
  AudioContext?: unknown;
  webkitAudioContext?: unknown;
}

let mockOscillator: ReturnType<typeof createOscillatorMock>;
let mockGain: ReturnType<typeof createGainMock>;
let mockContext: ReturnType<typeof createContextMock>;

function createOscillatorMock() {
  return {
    type: '',
    frequency: { setValueAtTime: jest.fn() },
    connect: jest.fn(),
    start: jest.fn(),
    stop: jest.fn(),
  };
}

function createGainMock() {
  return {
    gain: { setValueAtTime: jest.fn(), exponentialRampToValueAtTime: jest.fn() },
    connect: jest.fn(),
  };
}

function createContextMock() {
  return {
    state: 'running',
    resume: jest.fn(),
    createOscillator: jest.fn(() => mockOscillator),
    createGain: jest.fn(() => mockGain),
    currentTime: 0,
  };
}

beforeEach(() => {
  mockOscillator = createOscillatorMock();
  mockGain = createGainMock();
  mockContext = createContextMock();
  (window as unknown as WebAudioWindow).AudioContext = jest.fn(() => mockContext);
  (window as unknown as WebAudioWindow).webkitAudioContext = undefined;
  jest.resetModules();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function loadWebAudio(): any {
  return jest.requireActual('./webAudio').webAudio;
}

describe('webAudio', () => {
  it('exports an object with four sound methods', () => {
    const webAudio = loadWebAudio();
    expect(typeof webAudio.success).toBe('function');
    expect(typeof webAudio.tap).toBe('function');
    expect(typeof webAudio.notify).toBe('function');
    expect(typeof webAudio.celebrate).toBe('function');
  });

  it('success() creates oscillator and gain nodes', () => {
    const webAudio = loadWebAudio();
    webAudio.success();
    expect(mockContext.createOscillator).toHaveBeenCalled();
    expect(mockContext.createGain).toHaveBeenCalled();
    expect(mockOscillator.start).toHaveBeenCalled();
    expect(mockOscillator.stop).toHaveBeenCalled();
  });

  it('tap() calls createOscillator', () => {
    const webAudio = loadWebAudio();
    webAudio.tap();
    expect(mockContext.createOscillator).toHaveBeenCalled();
  });

  it('notify() calls createOscillator', () => {
    const webAudio = loadWebAudio();
    webAudio.notify();
    expect(mockContext.createOscillator).toHaveBeenCalled();
  });

  it('celebrate() calls createOscillator', () => {
    const webAudio = loadWebAudio();
    webAudio.celebrate();
    expect(mockContext.createOscillator).toHaveBeenCalled();
  });

  it('release() calls createOscillator', () => {
    const webAudio = loadWebAudio();
    webAudio.release();
    expect(mockContext.createOscillator).toHaveBeenCalled();
  });

  it('waits for a suspended context to resume before scheduling', async () => {
    // Browsers hand back a suspended context until a user gesture. Scheduling
    // straight away puts the tone at a `currentTime` that has already passed
    // by the time it wakes, so the first sound after page load was dropped.
    let wake: () => void = () => {};
    mockContext.state = 'suspended';
    mockContext.resume = jest.fn(() => new Promise<void>((res) => (wake = res)));

    const webAudio = loadWebAudio();
    webAudio.tap();
    expect(mockContext.resume).toHaveBeenCalled();
    expect(mockContext.createOscillator).not.toHaveBeenCalled();

    wake();
    await Promise.resolve();
    expect(mockContext.createOscillator).toHaveBeenCalled();
  });

  it('handles missing AudioContext gracefully', () => {
    (window as unknown as WebAudioWindow).AudioContext = undefined;
    const webAudio = loadWebAudio();
    expect(() => webAudio.success()).not.toThrow();
    expect(() => webAudio.tap()).not.toThrow();
  });
});
