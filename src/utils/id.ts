/**
 * Lightweight unique id generator for optimistic / offline-first creation.
 * Server rows use Postgres `gen_random_uuid()`; locally created entities get a
 * client id so they can be rendered before a round-trip completes.
 */
export function createId(prefix = 'id'): string {
  const random = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${prefix}_${time}${random}`;
}

export function isLocalId(id: string): boolean {
  return id.includes('_') && !/^[0-9a-f]{8}-/i.test(id);
}
