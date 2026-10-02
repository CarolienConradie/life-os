import { readFileSync } from 'node:fs';
import path from 'node:path';

import { checkBudgets, formatBytes, formatReport, matches, passed } from './perfBudget.mjs';

// `process.cwd()`, not `import.meta.url`: babel-preset-expo compiles these for
// Hermes, which has no `import.meta`. Jest runs from the project root.
const root = process.cwd();

const group = (over = {}) => ({
  raw: 2_337_331,
  gzip: 615_274,
  brotli: 483_165,
  files: 3,
  ...over,
});
const budget = (over = {}) => ({
  name: 'JavaScript',
  pattern: '**/*.js',
  maxGzipBytes: 647_000,
  ...over,
});

describe('checkBudgets', () => {
  it('passes a build inside its ceiling and reports the headroom', () => {
    const [r] = checkBudgets({ JavaScript: group() }, [budget()]);
    expect(r.ok).toBe(true);
    expect(r.headroomBytes).toBe(647_000 - 615_274);
    expect(r.headroomPct).toBeCloseTo(4.9, 1);
  });

  it('fails a build over its ceiling and says by how much', () => {
    const [r] = checkBudgets({ JavaScript: group({ gzip: 700_000 }) }, [budget()]);
    expect(r.ok).toBe(false);
    expect(r.headroomBytes).toBe(647_000 - 700_000);
    expect(formatReport([r])).toMatch(/OVER/);
  });

  it('passes a build exactly on its ceiling', () => {
    // The budget is what is allowed, not what is almost allowed.
    const [r] = checkBudgets({ JavaScript: group({ gzip: 647_000 }) }, [budget()]);
    expect(r.ok).toBe(true);
  });

  it('fails when a budget matched nothing at all', () => {
    // The failure mode this guards: a renamed output directory, or a build that
    // emitted nothing, measured as zero bytes and reported as a comfortable
    // pass. A guard that goes green when it stops measuring is worse than none.
    const [r] = checkBudgets({}, [budget()]);
    expect(r.ok).toBe(false);
    expect(r.missing).toBe(true);
    expect(formatReport([r])).toMatch(/nothing matched/);
  });

  it('fails a run with no budgets rather than vacuously passing', () => {
    expect(passed(checkBudgets({}, []))).toBe(false);
  });

  it('needs every budget to pass, not just one', () => {
    const results = checkBudgets({ JavaScript: group(), Everything: group({ gzip: 9_000_000 }) }, [
      budget(),
      budget({ name: 'Everything', pattern: '**/*', maxGzipBytes: 914_000 }),
    ]);
    expect(passed(results)).toBe(false);
  });
});

describe('matches', () => {
  // This is where the first version of the budget was wrong, and the way it was
  // wrong is the dangerous one: it matched too little and therefore passed.
  const REAL_BUNDLE = '_expo/static/js/web/index-effef621ecce272b529803da7a242df8.js';

  it('finds the bundle where Expo actually puts it', () => {
    expect(matches(REAL_BUNDLE, '**/*.js')).toBe(true);
  });

  it('still matches files at the top level', () => {
    // `**/` has to mean "any number of directories, including none".
    expect(matches('sw.js', '**/*.js')).toBe(true);
    expect(matches('index.html', '**/*.js')).toBe(false);
  });

  it('matches everything under **/*', () => {
    expect(matches(REAL_BUNDLE, '**/*')).toBe(true);
    expect(matches('favicon.ico', '**/*')).toBe(true);
  });

  it('does not let a single * cross a directory boundary', () => {
    expect(matches('a/b.js', '*.js')).toBe(false);
    expect(matches('b.js', '*.js')).toBe(true);
  });

  it('treats a dot as a literal, not as any character', () => {
    expect(matches('swajs', '**/*.js')).toBe(false);
  });
});

describe('formatBytes', () => {
  it('scales to the unit a human would use', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(615_274)).toBe('600.9 KiB');
    expect(formatBytes(2_337_331)).toBe('2.23 MiB');
  });
});

describe('perf-budget.json', () => {
  // The committed file is an input to a build gate, so a typo in it should fail
  // here rather than at 2am in CI with a confusing stack trace.
  const config = JSON.parse(readFileSync(path.join(root, 'perf-budget.json'), 'utf8'));

  it('has a usable budget for every entry', () => {
    expect(config.budgets.length).toBeGreaterThan(0);
    for (const b of config.budgets) {
      expect(typeof b.name).toBe('string');
      expect(typeof b.pattern).toBe('string');
      expect(Number.isFinite(b.maxGzipBytes)).toBe(true);
      expect(b.maxGzipBytes).toBeGreaterThan(0);
    }
  });

  it('covers the JavaScript bundle, which is the number that matters', () => {
    expect(config.budgets.some((b) => b.pattern === '**/*.js')).toBe(true);
  });
});
