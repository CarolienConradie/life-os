/**
 * `sentry.ts` reads its DSN once, at import, so each case loads a fresh copy.
 */
type SentryWrapper = typeof import('./sentry');

function loadSentry({ dsn, dev }: { dsn?: string; dev: boolean }): SentryWrapper {
  jest.resetModules();
  const previousDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  const previousDev = global.__DEV__;
  if (dsn === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN;
  else process.env.EXPO_PUBLIC_SENTRY_DSN = dsn;
  global.__DEV__ = dev;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./sentry') as SentryWrapper;
  } finally {
    if (previousDsn === undefined) delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    else process.env.EXPO_PUBLIC_SENTRY_DSN = previousDsn;
    global.__DEV__ = previousDev;
  }
}

describe('captureException with no Sentry configured', () => {
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    consoleError.mockRestore();
  });

  it('prints in development, where the console is the point', () => {
    const sentry = loadSentry({ dev: true });
    global.__DEV__ = true;

    sentry.captureException(new Error('boom'), { taskTitle: 'Call Mom' });

    expect(consoleError).toHaveBeenCalledTimes(1);
  });

  it('prints nothing in a shipped app', () => {
    // `context` carries whatever the failing call was working on — a task's
    // title, a reflection. Nobody reads a production console, and printing it
    // there hands the user's own writing to anyone with DevTools open.
    const sentry = loadSentry({ dev: false });
    global.__DEV__ = false;

    sentry.captureException(new Error('boom'), { taskTitle: 'Call Mom' });

    expect(consoleError).not.toHaveBeenCalled();
    global.__DEV__ = true;
  });

  it('reports itself as disabled, and init and setUser do nothing', () => {
    const sentry = loadSentry({ dev: false });
    global.__DEV__ = false;

    expect(sentry.isSentryEnabled).toBe(false);
    expect(() => sentry.initSentry()).not.toThrow();
    expect(() => sentry.setUser({ id: 'u1' })).not.toThrow();
    expect(consoleError).not.toHaveBeenCalled();
    global.__DEV__ = true;
  });

  it('is enabled once a DSN is set', () => {
    const sentry = loadSentry({ dsn: 'https://key@o1.ingest.sentry.io/2', dev: false });
    global.__DEV__ = true;
    expect(sentry.isSentryEnabled).toBe(true);
  });
});
