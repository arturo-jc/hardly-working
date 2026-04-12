import chokidar, { type FSWatcher } from 'chokidar';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyBaseLogger } from 'fastify';

import { db } from '../db.js';
import { SyncTrigger } from '../lib/sync-trigger.js';
import { syncBrowserProfile } from './browser-sync.service.js';

let watcher: FSWatcher | null = null;
let log: FastifyBaseLogger | null = null;
let trigger: SyncTrigger | null = null;

// Map from each watched History* file path → browser_profile.id, so the
// chokidar handler can figure out which profile to sync.
let watchedFileToProfileId = new Map<string, number>();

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
  // Any browser profile referenced by at least one project is "active."
  return db
    .prepare<[], ProfileRoot>(
      `SELECT DISTINCT bp.id AS id, bp.path AS path
         FROM browser_profiles bp
         JOIN project_browser_profiles pbp ON pbp.browser_profile_id = bp.id`,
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

export function initBrowserWatcher(logger: FastifyBaseLogger): void {
  log = logger;
  trigger = new SyncTrigger({
    name: 'browser-watcher',
    // Chrome writes to the History DB in bursts as the user browses. A
    // longer debounce than the git watcher avoids unnecessary repeated
    // snapshots while the user is actively navigating.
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

  // Initial sync for every active profile. The cursor makes repeat boots
  // cheap, and this is what imports history for a newly linked profile.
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
}
