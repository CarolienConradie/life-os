const mockUpsert = jest.fn();
jest.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => ({ upsert: (...args: unknown[]) => mockUpsert(table, ...args) }),
  },
}));

import { uiEventsService } from './uiEventsService';

beforeEach(() => mockUpsert.mockReset().mockResolvedValue({ error: null }));

describe('uiEventsService.insert', () => {
  it('sends a batch as one request, skipping events that already landed', async () => {
    await uiEventsService.insert([
      {
        id: 'e1',
        userId: 'u1',
        occurredAt: '2026-10-22T07:00:00.000Z',
        kind: 'screen_view',
        name: 'Dashboard',
        durationMs: 42_000,
        device: 'web-touch',
      },
      {
        id: 'e2',
        userId: 'u1',
        occurredAt: '2026-10-22T07:00:10.000Z',
        kind: 'tap',
        name: 'habit.tick',
        device: 'web-touch',
      },
    ]);

    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(mockUpsert).toHaveBeenCalledWith(
      'ui_events',
      [
        {
          id: 'e1',
          user_id: 'u1',
          occurred_at: '2026-10-22T07:00:00.000Z',
          kind: 'screen_view',
          name: 'Dashboard',
          duration_ms: 42_000,
          device: 'web-touch',
        },
        {
          id: 'e2',
          user_id: 'u1',
          occurred_at: '2026-10-22T07:00:10.000Z',
          kind: 'tap',
          name: 'habit.tick',
          duration_ms: null,
          device: 'web-touch',
        },
      ],
      { onConflict: 'id', ignoreDuplicates: true },
    );
  });

  it('throws what the server refused, so the outbox keeps the batch', async () => {
    mockUpsert.mockResolvedValue({ error: { message: 'violates check constraint' } });

    await expect(
      uiEventsService.insert([
        {
          id: 'e1',
          userId: 'u1',
          occurredAt: '2026-10-22T07:00:00.000Z',
          kind: 'tap',
          name: 'habit.tick',
          device: 'ios',
        },
      ]),
    ).rejects.toThrow('violates check constraint');
  });

  it('sends nothing for an empty batch', async () => {
    await uiEventsService.insert([]);
    expect(mockUpsert).not.toHaveBeenCalled();
  });
});
