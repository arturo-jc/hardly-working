import chokidar, { type FSWatcher } from 'chokidar';
import { statSync } from 'node:fs';
import { basename } from 'node:path';
import { eq } from 'drizzle-orm';

import { db } from '../db/client';
import {
  directories,
  fileChanges,
  projectDirectories,
  projectFileChanges,
  type FileChangeType,
} from '../db/schema';
import { recordAttributionChanges } from '../events/attribution';
import { normalizeFilepath } from '../events/filepath-matcher';
import type { Logger } from '../../shared/logger';

let watcher: FSWatcher | null = null;
let log: Logger | null = null;

let rootToDirectoryId = new Map<string, number>();
let watchedRoots: string[] = [];

function recordChange(
  changeType: FileChangeType,
  filepath: string,
  directoryId: number,
  extra: Record<string, unknown> = {},
) {
  db.transaction((tx) => {
    const time = new Date().toISOString();
    const inserted = tx
      .insert(fileChanges)
      .values({
        changeType,
        time,
        filename: basename(filepath),
        filepath,
        filepathNorm: normalizeFilepath(filepath),
        directoryId,
        extra: JSON.stringify(extra),
      })
      .returning({ id: fileChanges.id })
      .get();
    const fileChangeId = inserted!.id;

    const targets = tx
      .select({ projectId: projectDirectories.projectId })
      .from(projectDirectories)
      .where(eq(projectDirectories.directoryId, directoryId))
      .all();
    for (const t of targets) {
      tx.insert(projectFileChanges)
        .values({ projectId: t.projectId, fileChangeId })
        .onConflictDoNothing()
        .run();
    }
    // `time` is always in the open month, but within the idle margin after a
    // month rollover this event can extend a period out of the just-closed
    // month; the invalidator no-ops in memory in every other case.
    recordAttributionChanges(
      targets.map((t) => ({ projectId: t.projectId, time })),
      tx,
    );
  });
}

function findRoot(filepath: string, roots: string[]): string {
  let best = '';
  for (const r of roots) {
    if (filepath === r || filepath.startsWith(r.endsWith('/') ? r : r + '/')) {
      if (r.length > best.length) best = r;
    }
  }
  return best || roots[0] || '';
}

function isValidDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

type DirectoryRoot = { id: number; path: string };

function loadActiveDirectories(): DirectoryRoot[] {
  return db
    .selectDistinct({ id: directories.id, path: directories.path })
    .from(directories)
    .innerJoin(
      projectDirectories,
      eq(projectDirectories.directoryId, directories.id),
    )
    .all();
}

export async function startFileWatcher(): Promise<void> {
  if (!log) {
    throw new Error(
      'file watcher not initialized — call initFileWatcher(log) first',
    );
  }

  if (watcher) {
    await watcher.close();
    watcher = null;
  }
  rootToDirectoryId = new Map();
  watchedRoots = [];

  const all = loadActiveDirectories();
  if (all.length === 0) {
    log.warn(
      'file-watcher: no project directories configured — no file changes will be tracked. ' +
        'Add a directory to a project to start watching.',
    );
    return;
  }

  const valid = all.filter((d) => isValidDirectory(d.path));
  const dropped = all.filter((d) => !isValidDirectory(d.path));
  if (dropped.length > 0) {
    log.warn(
      { dropped: dropped.map((d) => d.path) },
      'file-watcher: some configured directories no longer exist and were dropped',
    );
  }
  if (valid.length === 0) {
    log.warn(
      'file-watcher: every configured directory was invalid — nothing is being watched.',
    );
    return;
  }

  for (const d of valid) rootToDirectoryId.set(d.path, d.id);
  const roots = valid.map((d) => d.path);
  watchedRoots = roots;

  watcher = chokidar.watch(roots, {
    ignoreInitial: true,
    ignored: (path) => /(^|[/\\])\../.test(path),
    persistent: true,
  });

  watcher.on('add', (path, stats) => {
    const root = findRoot(path, roots);
    const id = rootToDirectoryId.get(root);
    if (id === undefined) return;
    recordChange('create', path, id, {
      size: stats?.size,
      mtime: stats?.mtime?.toISOString(),
    });
  });
  watcher.on('change', (path, stats) => {
    const root = findRoot(path, roots);
    const id = rootToDirectoryId.get(root);
    if (id === undefined) return;
    recordChange('modify', path, id, {
      size: stats?.size,
      mtime: stats?.mtime?.toISOString(),
    });
  });
  watcher.on('unlink', (path) => {
    const root = findRoot(path, roots);
    const id = rootToDirectoryId.get(root);
    if (id === undefined) return;
    recordChange('delete', path, id);
  });

  log.info({ watching: roots }, 'file-watcher: started');
}

export async function restartFileWatcher(): Promise<void> {
  await startFileWatcher();
}

export async function stopFileWatcher(): Promise<void> {
  if (watcher) {
    await watcher.close();
    watcher = null;
  }
  rootToDirectoryId = new Map();
  watchedRoots = [];
}

export function initFileWatcher(logger: Logger): void {
  log = logger;
}

export function getFileWatcherStatus(): {
  initialized: boolean;
  running: boolean;
  watching: string[];
} {
  return {
    initialized: log !== null,
    running: watcher !== null,
    watching: [...watchedRoots],
  };
}
