import { beforeEach, describe, expect, it, vi } from 'vitest';

async function setup(repos: Array<{ id: number; path: string }>) {
  const handlers = new Map<string, (path: string) => void>();
  const close = vi.fn(async () => undefined);
  const watch = vi.fn((_paths: string[], _options: unknown) => ({
    close,
    on: vi.fn((event: string, handler: (path: string) => void) => handlers.set(event, handler)),
  }));
  const syncRepo = vi.fn(async () => ({ imported: 0 }));
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

  vi.doMock('chokidar', () => ({ default: { watch } }));
  vi.doMock('node:fs', () => ({
    statSync: vi.fn((path: string) => ({ isDirectory: () => path !== '/bad' })),
    existsSync: vi.fn((path: string) => !path.startsWith('/bad/')),
  }));
  vi.doMock('../../db/client', () => ({ db: {
    selectDistinct: () => ({ from: () => ({ innerJoin: () => ({ all: () => repos }) }) }),
  } }));
  vi.doMock('../../db/schema', () => ({
    repos: { id: 'id', path: 'path' },
    projectRepos: { repoId: 'repoId' },
  }));
  vi.doMock('drizzle-orm', () => ({ eq: vi.fn() }));
  vi.doMock('./sync', () => ({ syncRepo }));

  const module = await import('./watcher');
  module.initGitWatcher(logger);
  return { module, handlers, close, watch, syncRepo, logger };
}

describe('git watcher', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });

  it('drops invalid repos without preventing valid repos from starting', async () => {
    const ctx = await setup([{ id: 1, path: '/bad' }, { id: 2, path: '/repo' }]);
    await ctx.module.startGitWatcher();

    expect(ctx.module.getGitWatcherStatus()).toMatchObject({ running: true, watching: ['/repo'] });
    expect(ctx.logger.warn).toHaveBeenCalledWith(
      { dropped: ['/bad'] },
      expect.stringContaining('no longer valid'),
    );
    expect(ctx.syncRepo).toHaveBeenCalledWith(2);
  });

  it('routes nested repo signals to the longest match and closes cleanly', async () => {
    const ctx = await setup([{ id: 1, path: '/repo' }, { id: 2, path: '/repo/nested' }]);
    await ctx.module.startGitWatcher();
    ctx.syncRepo.mockClear();

    ctx.handlers.get('change')!('/repo/nested/.git/HEAD');
    ctx.handlers.get('change')!('/repo/nested/.git/refs/heads/main');
    await vi.advanceTimersByTimeAsync(1500);
    expect(ctx.syncRepo).toHaveBeenCalledTimes(1);
    expect(ctx.syncRepo).toHaveBeenCalledWith(2);

    await ctx.module.restartGitWatcher();
    await ctx.module.stopGitWatcher();
    expect(ctx.close).toHaveBeenCalledTimes(2);
    expect(ctx.module.getGitWatcherStatus()).toMatchObject({ running: false, watching: [] });
    vi.useRealTimers();
  });
});
