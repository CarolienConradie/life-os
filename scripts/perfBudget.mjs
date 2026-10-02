// The pure half of the bundle-size budget: given what the build produced and
// what the budget allows, decide whether the build passes and say so readably.
// The IO — walking dist/, compressing, exiting — lives in perf-budget.mjs.
//
// ── Why a budget rather than a number in the README ─────────────────────────
//
// The README has carried bundle claims before ("the web bundle drops 17%"), and
// a number in prose is true on the day it is written and unverified forever
// after. A budget is the same number with a build attached to it: it fails on
// the commit that breaks it rather than at the next time somebody measures.
//
// ── Why gzip is the number the budget is set on ─────────────────────────────
//
// Vercel serves brotli to anything modern, so brotli is the honest figure for
// what most people download, and it is reported. The *budget* is on gzip
// because it is the floor — every browser gets at least this — and because
// brotli's ratio moves with the compressor's version, which would make the
// threshold drift for reasons that have nothing to do with the app.

/**
 * Does this file belong to this budget?
 *
 * `relPath` is slash-separated and relative to dist/. Enough glob for the
 * handful of patterns a budget file needs — `*` within one path segment, `**​/`
 * across them — rather than taking a dependency for it.
 *
 * Built in **one pass**. Expanding `**​/` to a regex and then expanding `*`
 * separately rewrites the `.*` the first step just produced, which silently
 * turned `**​/*.js` into a pattern matching only the top level: the 2.2 MiB
 * bundle under `dist/_expo/static/js/web/` went unmeasured and the budget
 * passed on 1.3 KiB of service worker.
 */
export function matches(relPath, pattern) {
  const source = pattern
    .split(/(\*\*\/|\*)/)
    .map((part) => {
      if (part === '**/') return '(?:[^/]+/)*';
      if (part === '*') return '[^/]*';
      return part.replace(/[.+^${}()|[\]\\?]/g, '\\$&');
    })
    .join('');
  return new RegExp(`^${source}$`).test(relPath);
}

/** Bytes, formatted the way a human reads a bundle size. */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1)} KiB`;
  return `${(kib / 1024).toFixed(2)} MiB`;
}

/**
 * Check measured groups against their budgets.
 *
 * `measured` is `{ [name]: { raw, gzip, brotli, files } }`; `budgets` is the
 * committed `perf-budget.json`. A budget naming a group the build did not
 * produce is a **failure**, not a pass: a renamed output directory or a build
 * that silently emitted nothing would otherwise show up as a green run with
 * nothing measured, which is the worst way for a guard to break.
 */
export function checkBudgets(measured, budgets) {
  return budgets.map((budget) => {
    const group = measured[budget.name];
    if (!group) {
      return {
        name: budget.name,
        ok: false,
        missing: true,
        maxGzip: budget.maxGzipBytes,
        message: `nothing matched ${budget.pattern} — the build produced no such files`,
      };
    }
    const ok = group.gzip <= budget.maxGzipBytes;
    return {
      name: budget.name,
      ok,
      missing: false,
      raw: group.raw,
      gzip: group.gzip,
      brotli: group.brotli,
      fileCount: group.files,
      maxGzip: budget.maxGzipBytes,
      // Negative when over. Reported either way, because a budget with 40% of
      // room left is as much a thing to act on as one that has none.
      headroomBytes: budget.maxGzipBytes - group.gzip,
      headroomPct: ((budget.maxGzipBytes - group.gzip) / budget.maxGzipBytes) * 100,
    };
  });
}

/** The table printed by CI and by `npm run perf:budget`. */
export function formatReport(results) {
  const lines = [];
  for (const r of results) {
    if (r.missing) {
      lines.push(`  ✗ ${r.name}: ${r.message}`);
      continue;
    }
    const mark = r.ok ? '✓' : '✗';
    const headroom = r.ok
      ? `${r.headroomPct.toFixed(1)}% under`
      : `${formatBytes(-r.headroomBytes)} OVER`;
    lines.push(
      `  ${mark} ${r.name} — gzip ${formatBytes(r.gzip)} of ${formatBytes(r.maxGzip)} (${headroom})`,
    );
    lines.push(
      `      ${r.fileCount} file${r.fileCount === 1 ? '' : 's'} · raw ${formatBytes(r.raw)} · brotli ${formatBytes(r.brotli)}`,
    );
  }
  return lines.join('\n');
}

/** Whether the whole run passed. Empty results fail — see `checkBudgets`. */
export function passed(results) {
  return results.length > 0 && results.every((r) => r.ok);
}
