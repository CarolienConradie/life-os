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

export function isLocalId(_id: string): boolean {
  // Both client and server ids are now UUID v4 — indistinguishable by format.
  // Callers should rely on the sync queue / server response set to determine
  // whether a record is pending.
  return false;
}
