import chokidar, { type FSWatcher } from 'chokidar';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';

import { db } from '../../core/db/client';
import { browserProfiles, projectBrowserProfiles } from '../../core/db/schema';
import type { Logger } from '../../shared/logger';
import { SyncTrigger } from '../lib/sync-trigger';
import { syncBrowserProfile } from './browser-sync.service';

let watcher: FSWatcher | null = null;
let log: Logger | null = null;
let trigger: SyncTrigger | null = null;

let watchedFileToProfileId = new Map<string, number>();
let watchedProfiles: string[] = [];

function isValidBrowserProfile(path: string): boolean {
  try {
    if (!statSync(path).isDirectory()) return false;
  } catch {
    return false;
  }
  return existsSync(join(path, 'History'));
}

type ProfileRoot = { id: number; path: string };

function loadActiveBrowserProfiles(): ProfileRoot[] {
  return db
    .selectDistinct({ id: browserProfiles.id, path: browserProfiles.path })
    .from(browserProfiles)
    .innerJoin(
      projectBrowserProfiles,
      eq(projectBrowserProfiles.browserProfileId, browserProfiles.id),
    )
    .all();
}

function historyFilesFor(profilePath: string): string[] {
  return [
    join(profilePath, 'History'),
    join(profilePath, 'History-journal'),
    join(profilePath, 'History-wal'),
  ];
}

export function initBrowserWatcher(logger: Logger): void {
  log = logger;
  trigger = new SyncTrigger({
    name: 'browser-watcher',
    debounceMs: 3000,
    logger,
    onSync: async (profileId) => {
      const result = await syncBrowserProfile(profileId);
      if (result.imported > 0) {
        log?.info(
          { profileId, imported: result.imported },
          'browser-sync: imported website visits',
        );
      }
    },
  });
}

export async function startBrowserWatcher(): Promise<void> {
  if (!log || !trigger) {
    throw new Error(
      'browser watcher not initialized — call initBrowserWatcher(log) first',
    );
  }

  if (watcher) {
    await watcher.close();
    watcher = null;
  }
  trigger.reset();
  watchedFileToProfileId = new Map();
  watchedProfiles = [];

  const all = loadActiveBrowserProfiles();
  if (all.length === 0) {
    log.warn(
      'browser-watcher: no project browser profiles configured — no browser sync will run.',
    );
    return;
  }

  const valid = all.filter((p) => isValidBrowserProfile(p.path));
  const dropped = all.filter((p) => !isValidBrowserProfile(p.path));
  if (dropped.length > 0) {
    log.warn(
      { dropped: dropped.map((p) => p.path) },
      'browser-watcher: some configured browser profiles are no longer valid and were dropped',
    );
  }
  if (valid.length === 0) {
    log.warn(
      'browser-watcher: every configured profile was invalid — nothing is being watched.',
    );
    return;
  }

  const watchPaths: string[] = [];
  for (const p of valid) {
    for (const f of historyFilesFor(p.path)) {
      watchedFileToProfileId.set(f, p.id);
      watchPaths.push(f);
    }
  }
  watchedProfiles = valid.map((p) => p.path);

  watcher = chokidar.watch(watchPaths, {
    ignoreInitial: true,
    persistent: true,
  });

  const dispatch = (eventPath: string) => {
    const id = watchedFileToProfileId.get(eventPath);
    if (id === undefined) return;
    trigger!.schedule(id);
  };

  watcher.on('add', dispatch);
  watcher.on('change', dispatch);
  watcher.on('unlink', dispatch);

  for (const p of valid) void trigger.runNow(p.id);

  log.info(
    { watching: valid.map((p) => p.path) },
    'browser-watcher: started',
  );
}

export async function restartBrowserWatcher(): Promise<void> {
  await startBrowserWatcher();
}

export async function stopBrowserWatcher(): Promise<void> {
  if (watcher) {
    await watcher.close();
    watcher = null;
  }
  trigger?.reset();
  watchedFileToProfileId = new Map();
  watchedProfiles = [];
}

export function getBrowserWatcherStatus(): {
  initialized: boolean;
  running: boolean;
  watching: string[];
} {
  return {
    initialized: log !== null && trigger !== null,
    running: watcher !== null,
    watching: [...watchedProfiles],
  };
}
