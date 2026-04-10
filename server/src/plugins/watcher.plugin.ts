import type { FastifyPluginAsync } from 'fastify';
import chokidar, { type FSWatcher } from 'chokidar';
import { existsSync, statSync } from 'node:fs';
import { basename } from 'node:path';

import { db, getWatcherDirectories, setWatcherDirectories } from '../db.js';

let watcher: FSWatcher | null = null;
let activeDirectories: string[] = [];

const insertFileChange = db.prepare(
  `INSERT INTO file_changes (change_type, time, filename, filepath, directory, extra)
   VALUES (?, ?, ?, ?, ?, ?)`,
);

function recordChange(
  changeType: 'create' | 'modify' | 'delete',
  filepath: string,
  directory: string,
  extra: Record<string, unknown> = {},
) {
  insertFileChange.run(
    changeType,
    new Date().toISOString(),
    basename(filepath),
    filepath,
    directory,
    JSON.stringify(extra),
  );
}

function findRoot(filepath: string, roots: string[]): string {
  // Pick the longest root that prefixes the filepath.
  let best = '';
  for (const r of roots) {
    if (filepath === r || filepath.startsWith(r.endsWith('/') ? r : r + '/')) {
      if (r.length > best.length) best = r;
    }
  }
  return best || roots[0] || '';
}

async function startWatcher(directories: string[]): Promise<void> {
  if (watcher) {
    await watcher.close();
    watcher = null;
  }
  activeDirectories = directories.filter((d) => {
    try {
      return existsSync(d) && statSync(d).isDirectory();
    } catch {
      return false;
    }
  });
  if (activeDirectories.length === 0) return;

  watcher = chokidar.watch(activeDirectories, {
    ignoreInitial: true,
    ignored: (path) => /(^|[\/\\])\../.test(path),
    persistent: true,
  });

  watcher.on('add', (path, stats) => {
    recordChange('create', path, findRoot(path, activeDirectories), {
      size: stats?.size,
      mtime: stats?.mtime?.toISOString(),
    });
  });
  watcher.on('change', (path, stats) => {
    recordChange('modify', path, findRoot(path, activeDirectories), {
      size: stats?.size,
      mtime: stats?.mtime?.toISOString(),
    });
  });
  watcher.on('unlink', (path) => {
    recordChange('delete', path, findRoot(path, activeDirectories));
  });
}

export const watcherPlugin: FastifyPluginAsync = async (app) => {
  // Boot the watcher with whatever's in the DB.
  await startWatcher(getWatcherDirectories());

  app.get('/api/watcher/config', async () => {
    return { directories: getWatcherDirectories() };
  });

  app.put<{ Body: { directories: string[] } }>('/api/watcher/config', async (req, reply) => {
    const { directories } = req.body ?? { directories: [] };
    if (!Array.isArray(directories) || directories.some((d) => typeof d !== 'string')) {
      return reply.code(400).send({ error: 'directories must be an array of strings' });
    }
    setWatcherDirectories(directories);
    await startWatcher(directories);
    return { directories: getWatcherDirectories(), active: activeDirectories };
  });

  app.post('/api/watcher/restart', async () => {
    await startWatcher(getWatcherDirectories());
    return { directories: getWatcherDirectories(), active: activeDirectories };
  });

  app.addHook('onClose', async () => {
    if (watcher) {
      await watcher.close();
      watcher = null;
    }
  });
};
