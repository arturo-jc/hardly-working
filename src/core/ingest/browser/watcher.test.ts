import { beforeEach, describe, expect, it, vi } from 'vitest';

async function setup(profiles: Array<{ id: number; path: string }>) {
  const handlers = new Map<string, (path: string) => void>();
  const close = vi.fn(async () => undefined);
  const watch = vi.fn((_paths: string[], _options: unknown) => ({
    close,
    on: vi.fn((event: string, handler: (path: string) => void) => handlers.set(event, handler)),
  }));
  const syncBrowserProfile = vi.fn(async () => ({ imported: 0 }));
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

  vi.doMock('chokidar', () => ({ default: { watch } }));
  vi.doMock('node:fs', () => ({
    statSync: vi.fn((path: string) => ({ isDirectory: () => path !== '/bad' })),
    existsSync: vi.fn((path: string) => !path.startsWith('/bad/')),
  }));
  vi.doMock('../../db/client', () => ({ db: {
    selectDistinct: () => ({ from: () => ({ innerJoin: () => ({ all: () => profiles }) }) }),
  } }));
  vi.doMock('../../db/schema', () => ({
    browserProfiles: { id: 'id', path: 'path' },
    projectBrowserProfiles: { browserProfileId: 'browserProfileId' },
  }));
  vi.doMock('drizzle-orm', () => ({ eq: vi.fn() }));
  vi.doMock('./sync', () => ({ syncBrowserProfile }));

  const module = await import('./watcher');
  module.initBrowserWatcher(logger);
  return { module, handlers, close, syncBrowserProfile, logger };
}

describe('browser watcher', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  it('drops invalid profiles without preventing valid profiles from starting', async () => {
    const ctx = await setup([{ id: 1, path: '/bad' }, { id: 2, path: '/profile' }]);
    await ctx.module.startBrowserWatcher();

    expect(ctx.module.getBrowserWatcherStatus()).toMatchObject({ running: true, watching: ['/profile'] });
    expect(ctx.logger.warn).toHaveBeenCalledWith(
      { dropped: ['/bad'] },
      expect.stringContaining('no longer valid'),
    );
    expect(ctx.syncBrowserProfile).toHaveBeenCalledWith(2);
  });

  it('debounces by profile independently and restart/stop clears status', async () => {
    const ctx = await setup([{ id: 1, path: '/one' }, { id: 2, path: '/two' }]);
    await ctx.module.startBrowserWatcher();
    ctx.syncBrowserProfile.mockClear();

    ctx.handlers.get('change')!('/one/History');
    ctx.handlers.get('change')!('/one/History-wal');
    ctx.handlers.get('change')!('/two/History');
    await vi.advanceTimersByTimeAsync(3000);
    expect(ctx.syncBrowserProfile.mock.calls).toEqual([[1], [2]]);

    await ctx.module.restartBrowserWatcher();
    await ctx.module.stopBrowserWatcher();
    expect(ctx.close).toHaveBeenCalledTimes(2);
    expect(ctx.module.getBrowserWatcherStatus()).toMatchObject({ running: false, watching: [] });
    vi.useRealTimers();
  });
});
