/**
 * What a reminder's link asks the app to open. A routine's reminder carries
 * `/?routine=<id>` (`routineReminderUrl`) so a tap lands in its player rather
 * than on Today; a task's carries `/?task=<id>` (`taskReminderUrl`) and opens
 * the task.
 *
 * Read with a pattern rather than `URL.searchParams`, which React Native's URL
 * does not implement — the parse has to be the same wherever it runs.
 */
export type ReminderLink =
  { kind: 'routine'; routineId: string } | { kind: 'task'; taskId: string };

export function reminderLink(url: string): ReminderLink | null {
  const match = /[?&](routine|task)=([^&#]+)/.exec(url);
  if (!match) return null;
  try {
    const id = decodeURIComponent(match[2]!);
    if (!id) return null;
    return match[1] === 'task' ? { kind: 'task', taskId: id } : { kind: 'routine', routineId: id };
  } catch {
    // A malformed escape is not an id.
    return null;
  }
}
