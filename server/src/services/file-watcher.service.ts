import chokidar, { type FSWatcher } from 'chokidar';
import { statSync } from 'node:fs';
import { basename } from 'node:path';
import type { FastifyBaseLogger } from 'fastify';

import { db } from '../db.js';

let watcher: FSWatcher | null = null;
let log: FastifyBaseLogger | null = null;

// Map from watched root path → directory_id, used to attribute incoming
// chokidar events back to the right `directories` row.
let rootToDirectoryId = new Map<string, number>();

const insertFileChange = db.prepare(
  `INSERT INTO file_changes (change_type, time, filename, filepath, directory_id, extra)
   VALUES (?, ?, ?, ?, ?, ?)`,
);

const insertAttributions = db.prepare(
  `INSERT OR IGNORE INTO project_file_changes (project_id, file_change_id)
   SELECT pd.project_id, ?
     FROM project_directories pd
    WHERE pd.directory_id = ?`,
);

const recordChangeTx = db.transaction(
  (
    changeType: 'create' | 'modify' | 'delete',
    time: string,
    filename: string,
    filepath: string,
    directoryId: number,
    extraJson: string,
  ) => {
    const result = insertFileChange.run(
      changeType,
      time,
      filename,
      filepath,
      directoryId,
      extraJson,
    );
    const fileChangeId = Number(result.lastInsertRowid);
    insertAttributions.run(fileChangeId, directoryId);
  },
);

function recordChange(
  changeType: 'create' | 'modify' | 'delete',
  filepath: string,
  directoryId: number,
  extra: Record<string, unknown> = {},
) {
  recordChangeTx(
    changeType,
    new Date().toISOString(),
    basename(filepath),
    filepath,
    directoryId,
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

function isValidDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

type DirectoryRoot = { id: number; path: string };

function loadActiveDirectories(): DirectoryRoot[] {
  // Any directory referenced by at least one project is "active" for the watcher.
  const rows = db
    .prepare<[], DirectoryRoot>(
      `SELECT DISTINCT d.id AS id, d.path AS path
         FROM directories d
         JOIN project_directories pd ON pd.directory_id = d.id`,
    )
    .all();
  return rows;
}

export async function startFileWatcher(): Promise<void> {
  if (!log) {
    throw new Error('file watcher not initialized — call initFileWatcher(log) first');
  }

  if (watcher) {
    await watcher.close();
    watcher = null;
  }
  rootToDirectoryId = new Map();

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
    log.warn('file-watcher: every configured directory was invalid — nothing is being watched.');
    return;
  }

  for (const d of valid) rootToDirectoryId.set(d.path, d.id);
  const roots = valid.map((d) => d.path);

  watcher = chokidar.watch(roots, {
    ignoreInitial: true,
    ignored: (path) => /(^|[\/\\])\../.test(path),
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
}

export function initFileWatcher(logger: FastifyBaseLogger): void {
  log = logger;
}
