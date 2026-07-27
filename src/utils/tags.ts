/**
 * Tag hygiene. Tags are free-form, but a little normalisation keeps "#Work",
 * "work " and "work" from becoming three different labels: lower-case, trimmed,
 * a leading '#' stripped, inner whitespace collapsed to a single hyphen.
 */
export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/\s+/g, '-');
}

/** Normalise, drop empties, and de-duplicate while preserving order. */
export function normalizeTags(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of raw) {
    const n = normalizeTag(t);
    if (n && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}
