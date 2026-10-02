// Measure what `npm run build:web` produced and hold it to perf-budget.json.
// The decisions and the formatting live in perfBudget.mjs, which has tests;
// this file is the IO.
//
// Run after a build:
//   npm run build:web && npm run perf:budget
//
// Exits non-zero when a budget is exceeded, so CI fails on the commit that
// regresses the bundle rather than at the next time anyone thinks to look.
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkBudgets, formatReport, matches, passed } from './perfBudget.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');

/** Every file under dist/, as paths relative to it. */
async function walk(dir, base = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const out = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full, base)));
    else out.push(path.relative(base, full));
  }
  return out;
}

async function measure(files, pattern) {
  // `matches` works in slash-separated paths; walk() returns platform ones.
  const matched = files.filter((f) => matches(f.split(path.sep).join('/'), pattern));
  if (matched.length === 0) return null;
  let raw = 0;
  let gzip = 0;
  let brotli = 0;
  for (const rel of matched) {
    const buf = await readFile(path.join(dist, rel));
    raw += buf.byteLength;
    // Level 9 and brotli quality 11 — what a CDN serves from its cache, not
    // what it compresses on the fly, so the number is the one a repeat visitor
    // actually downloads.
    gzip += gzipSync(buf, { level: 9 }).byteLength;
    brotli += brotliCompressSync(buf, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    }).byteLength;
  }
  return { raw, gzip, brotli, files: matched.length };
}

async function main() {
  const budgetPath = path.join(root, 'perf-budget.json');
  const { budgets } = JSON.parse(await readFile(budgetPath, 'utf8'));

  let files;
  try {
    files = await walk(dist);
  } catch {
    console.error(
      'No dist/ to measure. Run `npm run build:web` first — this checks a build, it does not make one.',
    );
    process.exit(1);
  }

  const measured = {};
  for (const budget of budgets) {
    const group = await measure(files, budget.pattern);
    if (group) measured[budget.name] = group;
  }

  const results = checkBudgets(measured, budgets);
  console.log('\nBundle budget\n');
  console.log(formatReport(results));
  console.log('');

  if (!passed(results)) {
    console.error(
      'Over budget. Either the change is worth the bytes — in which case raise the\n' +
        'number in perf-budget.json in the same commit, and say why — or it is not.\n',
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
