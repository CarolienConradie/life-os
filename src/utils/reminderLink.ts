/**
 * What a reminder's link asks the app to open. A routine's reminder carries
 * `/?routine=<id>` (`routineReminderUrl`) so a tap lands in its player rather
 * than on Today.
 *
 * Read with a pattern rather than `URL.searchParams`, which React Native's URL
 * does not implement — the parse has to be the same wherever it runs.
 */
export type ReminderLink = { kind: 'routine'; routineId: string };

export function reminderLink(url: string): ReminderLink | null {
  const match = /[?&]routine=([^&#]+)/.exec(url);
  if (!match) return null;
  try {
    const routineId = decodeURIComponent(match[1]!);
    return routineId ? { kind: 'routine', routineId } : null;
  } catch {
    // A malformed escape is not a routine id.
    return null;
  }
}
