/**
 * `config.ts` reads the environment once, at import. Each case therefore sets
 * the variables and then loads a fresh copy of the module.
 */
type Config = typeof import('./config');

function loadConfig(env: Record<string, string | undefined>): Config {
  jest.resetModules();
  const previous = { ...process.env };
  Object.assign(process.env, env);
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./config') as Config;
  } finally {
    process.env = previous;
  }
}

const REAL = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://abcdefghijklm.supabase.co',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: 'a-real-looking-anon-key',
};

// Exactly what .env.example ships with.
const EXAMPLE = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://your-project-ref.supabase.co',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: 'your-anon-public-key',
};

describe('Supabase configuration', () => {
  it('is configured when both values are real', () => {
    expect(loadConfig(REAL).isSupabaseConfigured).toBe(true);
  });

  describe('http is allowed only for a loopback host', () => {
    // `supabase start` serves the whole local stack over http on 127.0.0.1.
    // Requiring https outright meant the app could not be pointed at a local
    // stack at all, so every path needing a real backend — two devices racing
    // an edit, the conflict log, RLS in a browser — could only be exercised
    // against a hosted project with real data in it.
    it.each([
      ['http://127.0.0.1:54321', true],
      ['http://localhost:54321', true],
      ['http://[::1]:54321', true],
    ])('accepts %s', (url, expected) => {
      expect(loadConfig({ ...REAL, EXPO_PUBLIC_SUPABASE_URL: url }).isSupabaseConfigured).toBe(
        expected,
      );
    });

    // The part that must not have moved: plain http to anywhere else is still
    // refused, so a downgraded or mistyped hosted URL fails exactly as before.
    it.each([
      'http://abcdefghijklm.supabase.co',
      'http://example.com',
      'http://127.0.0.1.evil.com',
      'http://localhost.evil.com',
    ])('still refuses %s, loudly', (url) => {
      // A URL that fails the check alongside a present key is a
      // misconfiguration, not local-only mode, so it throws in dev rather than
      // quietly booting. That is the behaviour worth pinning.
      expect(() => loadConfig({ ...REAL, EXPO_PUBLIC_SUPABASE_URL: url })).toThrow(/misconfigured/);
    });

    it('still accepts https for a hosted project', () => {
      expect(loadConfig(REAL).isSupabaseConfigured).toBe(true);
    });
  });

  it('is unconfigured when both are unset', () => {
    expect(
      loadConfig({
        EXPO_PUBLIC_SUPABASE_URL: undefined,
        EXPO_PUBLIC_SUPABASE_ANON_KEY: undefined,
      }).isSupabaseConfigured,
    ).toBe(false);
  });

  it('treats an unedited .env.example as no backend, not as a backend', () => {
    // `cp .env.example .env` is step one in the README and the credentials are
    // optional, so this is what a first run actually looks like. The URL parses
    // and has a host, so nothing else here would catch it — and every write
    // would go to a host that does not exist.
    const config = loadConfig(EXAMPLE);
    expect(config.isSupabaseConfigured).toBe(false);
    expect(config.config.supabase.url).toBe('');
    expect(config.config.supabase.anonKey).toBe('');
  });

  it('does not throw on the placeholders, the way a half-filled .env does', () => {
    expect(() => loadConfig(EXAMPLE)).not.toThrow();
    expect(() => loadConfig({ ...REAL, EXPO_PUBLIC_SUPABASE_ANON_KEY: undefined })).toThrow(
      /misconfigured/,
    );
  });

  it('is loud about a .env that was only half-edited', () => {
    // A real key next to an untouched URL is not "no backend yet" — someone
    // meant to connect and missed a line. That is the case worth shouting at.
    expect(() =>
      loadConfig({
        EXPO_PUBLIC_SUPABASE_URL: 'https://your-project-ref.supabase.co',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: REAL.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      }),
    ).toThrow(/misconfigured/);
  });
});
