import { beforeEach, describe, expect, it, vi } from 'vitest';

const roots = [
  { id: 1, path: '/work' },
  { id: 2, path: '/work/nested' },
];

async function setup(activeRoots = roots) {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const close = vi.fn(async () => undefined);
  const watch = vi.fn((_paths: string[], _options: unknown) => ({
    close,
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      handlers.set(event, handler);
    }),
  }));
  const fileRows: Array<Record<string, unknown>> = [];
  const links: Array<Record<string, unknown>> = [];
  const invalidations: unknown[] = [];
  let nextId = 10;
  const tx = {
    insert: vi.fn((table: string) => ({
      values: (value: Record<string, unknown>) => {
        if (table === 'projectFileChanges') links.push(value);
        else fileRows.push(value);
        return {
          returning: () => ({ get: () => ({ id: nextId++ }) }),
          onConflictDoNothing: () => ({ run: () => undefined }),
        };
      },
    })),
    select: vi.fn(() => ({
      from: () => ({
        where: () => ({ all: () => [{ projectId: 101 }, { projectId: 102 }] }),
      }),
    })),
  };
  const db = {
    transaction: vi.fn((fn: (value: typeof tx) => void) => fn(tx)),
    selectDistinct: vi.fn(() => ({
      from: () => ({ innerJoin: () => ({ all: () => activeRoots }) }),
    })),
  };
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

  vi.doMock('chokidar', () => ({ default: { watch } }));
  vi.doMock('node:fs', () => ({
    statSync: vi.fn((path: string) => ({ isDirectory: () => path !== '/missing' })),
  }));
  vi.doMock('../db/client', () => ({ db }));
  vi.doMock('../db/schema', () => ({
    directories: { id: 'id', path: 'path' },
    fileChanges: { id: 'id' },
    projectDirectories: { projectId: 'projectId', directoryId: 'directoryId' },
    projectFileChanges: 'projectFileChanges',
  }));
  vi.doMock('drizzle-orm', () => ({ eq: vi.fn() }));
  vi.doMock('../events/checkpoints', () => ({
    invalidateCheckpointMonths: vi.fn((values: unknown) => invalidations.push(values)),
  }));
  vi.doMock('../events/filepath-matcher', () => ({ normalizeFilepath: (p: string) => p }));

  const module = await import('./file-watcher');
  module.initFileWatcher(logger);
  return { module, handlers, close, watch, fileRows, links, invalidations, logger };
}

describe('file watcher', () => {
  beforeEach(() => vi.resetModules());

  it('uses the longest matching root and attributes one canonical event to every project', async () => {
    const ctx = await setup();
    await ctx.module.startFileWatcher();

    ctx.handlers.get('add')!('/work/nested/src/a.ts', {
      size: 12,
      mtime: new Date('2025-01-01T00:00:00.000Z'),
    });

    expect(ctx.fileRows).toHaveLength(1);
    expect(ctx.fileRows[0]).toMatchObject({
      changeType: 'create',
      filepath: '/work/nested/src/a.ts',
      directoryId: 2,
    });
    expect(ctx.links).toEqual([
      { projectId: 101, fileChangeId: 10 },
      { projectId: 102, fileChangeId: 10 },
    ]);
    expect(ctx.invalidations[0]).toEqual([
      { projectId: 101, time: expect.any(String) },
      { projectId: 102, time: expect.any(String) },
    ]);
  });

  it('configures hidden paths to be ignored', async () => {
    const ctx = await setup();
    await ctx.module.startFileWatcher();
    const options = ctx.watch.mock.calls[0][1] as { ignored: (path: string) => boolean };

    expect(options.ignored('/work/.git/index')).toBe(true);
    expect(options.ignored('/work/src/index.ts')).toBe(false);
  });

  it('reports invalid roots while starting valid roots', async () => {
    const ctx = await setup([{ id: 1, path: '/missing' }, { id: 2, path: '/valid' }]);
    await ctx.module.startFileWatcher();

    expect(ctx.watch).toHaveBeenCalledWith(['/valid'], expect.any(Object));
    expect(ctx.logger.warn).toHaveBeenCalledWith(
      { dropped: ['/missing'] },
      expect.stringContaining('no longer exist'),
    );
    expect(ctx.module.getFileWatcherStatus()).toMatchObject({ running: true, watching: ['/valid'] });
  });

  it('restart and stop close the old watcher and clear status', async () => {
    const ctx = await setup([{ id: 1, path: '/valid' }]);
    await ctx.module.startFileWatcher();
    await ctx.module.restartFileWatcher();
    expect(ctx.close).toHaveBeenCalledTimes(1);

    await ctx.module.stopFileWatcher();
    expect(ctx.close).toHaveBeenCalledTimes(2);
    expect(ctx.module.getFileWatcherStatus()).toMatchObject({ running: false, watching: [] });
  });
});
