/**
 * Lightweight unique id generator for optimistic / offline-first creation.
 * Generates a valid UUID v4 so the id can be passed through to the database
 * directly — this ensures the id is consistent between client and server
 * regardless of whether creation was direct or via the sync engine.
 */
export function createId(_prefix = 'id'): string {
  const hex = '0123456789abcdef';
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return c === 'x' ? hex[r]! : hex[(r & 0x3) | 0x8]!;
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a string is a uuid — i.e. a generated id, not something a human
 *  typed. Used to keep raw ids out of the UI when a lookup misses. */
export function isUuid(id: string): boolean {
  return UUID_RE.test(id);
}

/**
 * Label to show for a category id that resolved to nothing — a category created
 * on another device before it had synced, or one since deleted. Showing the id
 * itself put a raw uuid on screen where a category name belonged.
 */
export function unresolvedCategoryLabel(id: string): string {
  return isUuid(id) ? 'Custom' : id;
}

export function isLocalId(_id: string): boolean {
  // Both client and server ids are now UUID v4 — indistinguishable by format.
  // Callers should rely on the sync queue / server response set to determine
  // whether a record is pending.
  return false;
}
