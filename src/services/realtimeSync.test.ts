import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';

jest.mock('./supabase', () => ({
  isSupabaseConfigured: true,
  supabase: { channel: jest.fn(), removeChannel: jest.fn() },
}));

import { handleChange, RELOAD_DEBOUNCE_MS, startRealtime, stopRealtime } from './realtimeSync';
import { supabase } from './supabase';

type Payload = RealtimePostgresChangesPayload<Record<string, unknown>>;

describe('realtimeSync.handleChange', () => {
  const reload = jest.fn();
  const remove = jest.fn();

  beforeEach(() => {
    reload.mockReset();
    remove.mockReset();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('applies a DELETE immediately via the remove handler', () => {
    handleChange('tasks', { reload, remove }, {
      eventType: 'DELETE',
      old: { id: 't1' },
    } as unknown as Payload);
    expect(remove).toHaveBeenCalledWith('t1');
    expect(reload).not.toHaveBeenCalled();
  });

  it('ignores a DELETE with no id (nothing to remove)', () => {
    handleChange('tasks', { reload, remove }, {
      eventType: 'DELETE',
      old: {},
    } as unknown as Payload);
    expect(remove).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('debounces INSERT/UPDATE reloads within the window', () => {
    handleChange('tasks', { reload, remove }, { eventType: 'INSERT' } as unknown as Payload);
    handleChange('tasks', { reload, remove }, { eventType: 'UPDATE' } as unknown as Payload);
    expect(reload).not.toHaveBeenCalled();

    jest.advanceTimersByTime(RELOAD_DEBOUNCE_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('realtimeSync channel lifecycle', () => {
  const channel = { on: jest.fn(), subscribe: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    (supabase.channel as jest.Mock).mockReturnValue(channel);
  });

  it('subscribes once and tears the channel down cleanly', () => {
    startRealtime('user-1');
    expect(supabase.channel).toHaveBeenCalledWith('lifeos-realtime');
    expect(channel.on).toHaveBeenCalled();
    expect(channel.subscribe).toHaveBeenCalled();

    stopRealtime();
    expect(supabase.removeChannel).toHaveBeenCalledWith(channel);
  });

  it('drops the previous channel before subscribing again', () => {
    startRealtime('user-1');
    startRealtime('user-2');
    expect(supabase.removeChannel).toHaveBeenCalledWith(channel);
    expect(supabase.channel).toHaveBeenCalledTimes(2);
  });
});
