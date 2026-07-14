import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Logger } from '../../shared/logger';
import { SyncTrigger } from './sync-trigger';

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('SyncTrigger', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('debounces repeated signals once per source and runs sources independently', async () => {
    const onSync = vi.fn(async () => undefined);
    const trigger = new SyncTrigger({ name: 'test', debounceMs: 100, onSync });

    trigger.schedule(1);
    trigger.schedule(1);
    trigger.schedule(2);
    await vi.advanceTimersByTimeAsync(99);
    expect(onSync).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(onSync.mock.calls).toEqual([[1], [2]]);
  });

  it('coalesces signals during a sync into exactly one follow-up run', async () => {
    let release!: () => void;
    const firstRun = new Promise<void>((resolve) => (release = resolve));
    const onSync = vi.fn(() => onSync.mock.calls.length === 1 ? firstRun : Promise.resolve());
    const trigger = new SyncTrigger({ name: 'test', debounceMs: 10, onSync });

    const running = trigger.runNow(7);
    trigger.runNow(7);
    trigger.runNow(7);
    expect(onSync).toHaveBeenCalledTimes(1);

    release();
    await running;
    await flush();
    expect(onSync).toHaveBeenCalledTimes(2);
  });

  it('logs failed syncs and permits later runs', async () => {
    const error = new Error('boom');
    const logger = { error: vi.fn() } as unknown as Logger;
    const onSync = vi.fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(undefined);
    const trigger = new SyncTrigger({ name: 'test', debounceMs: 10, onSync, logger });

    await trigger.runNow(3);
    await trigger.runNow(3);

    expect(onSync).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledWith(
      { err: error, sourceId: 3 },
      'test: sync failed',
    );
  });

  it('reset clears debounce timers and pending reruns', async () => {
    let release!: () => void;
    const firstRun = new Promise<void>((resolve) => (release = resolve));
    const onSync = vi.fn(() => firstRun);
    const trigger = new SyncTrigger({ name: 'test', debounceMs: 10, onSync });

    trigger.schedule(1);
    const running = trigger.runNow(2);
    trigger.runNow(2);
    trigger.reset();
    await vi.runAllTimersAsync();
    expect(onSync).toHaveBeenCalledTimes(1);

    release();
    await running;
    await flush();
    expect(onSync).toHaveBeenCalledTimes(1);
  });
});
