import chokidar, { type FSWatcher } from 'chokidar';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyBaseLogger } from 'fastify';

import { db } from '../db.js';
import { SyncTrigger } from '../lib/sync-trigger.js';
import { syncRepo } from './git-sync.service.js';

let watcher: FSWatcher | null = null;
let log: FastifyBaseLogger | null = null;
let trigger: SyncTrigger | null = null;

// Map from a watched `.git` directory path → repo_id, used to attribute
// chokidar events back to the right `repos` row. We map by `.git` (not by
// repo root) because every event chokidar emits is rooted in `.git`.
let gitDirToRepoId = new Map<string, number>();

function isValidRepo(path: string): boolean {
  try {
    if (!statSync(path).isDirectory()) return false;
  } catch {
    return false;
  }
  return existsSync(join(path, '.git'));
}

type RepoRoot = { id: number; path: string };

function loadActiveRepos(): RepoRoot[] {
  // Any repo referenced by at least one project is "active" for the watcher.
  return db
    .prepare<[], RepoRoot>(
      `SELECT DISTINCT r.id AS id, r.path AS path
         FROM repos r
         JOIN project_repos pr ON pr.repo_id = r.id`,
    )
    .all();
}

function findGitDirForEvent(eventPath: string): number | null {
  // Longest matching `.git` directory wins, so a repo nested inside another
  // repo's working tree still attributes correctly. Most repos won't trip
  // this, but it costs us nothing to be precise.
  let bestLen = -1;
  let bestId: number | null = null;
  for (const [gitDir, id] of gitDirToRepoId) {
    if (eventPath === gitDir || eventPath.startsWith(gitDir + '/')) {
      if (gitDir.length > bestLen) {
        bestLen = gitDir.length;
        bestId = id;
      }
    }
  }
  return bestId;
}

export function initGitWatcher(logger: FastifyBaseLogger): void {
  log = logger;
  trigger = new SyncTrigger({
    name: 'git-watcher',
    // Most "commit landed" bursts in `.git` resolve well within a second:
    // ref update + reflog write + packed-refs rewrite. 1.5s gives us a
    // little headroom and keeps the watcher responsive.
    debounceMs: 1500,
    logger,
    onSync: async (repoId) => {
      const result = await syncRepo(repoId);
      if (result.imported > 0) {
        log?.info(
          { repoId, imported: result.imported },
          'git-sync: imported commits',
        );
      }
    },
  });
}

export async function startGitWatcher(): Promise<void> {
  if (!log || !trigger) {
    throw new Error('git watcher not initialized — call initGitWatcher(log) first');
  }

  if (watcher) {
    await watcher.close();
    watcher = null;
  }
  trigger.reset();
  gitDirToRepoId = new Map();

  const all = loadActiveRepos();
  if (all.length === 0) {
    log.warn(
      'git-watcher: no project repos configured — no git sync will run. ' +
        'Link a repo to a project to start watching.',
    );
    return;
  }

  const valid = all.filter((r) => isValidRepo(r.path));
  const dropped = all.filter((r) => !isValidRepo(r.path));
  if (dropped.length > 0) {
    log.warn(
      { dropped: dropped.map((r) => r.path) },
      'git-watcher: some configured repos are no longer valid and were dropped',
    );
  }
  if (valid.length === 0) {
    log.warn('git-watcher: every configured repo was invalid — nothing is being watched.');
    return;
  }

  // Watch only the `.git` metadata files that change when commits or branch
  // tips move. Watching the whole `.git` tree would dispatch on every
  // object/pack write — wasteful, and not what we need as a signal.
  const watchPaths: string[] = [];
  for (const r of valid) {
    const gitDir = join(r.path, '.git');
    gitDirToRepoId.set(gitDir, r.id);
    watchPaths.push(
      join(gitDir, 'HEAD'),
      join(gitDir, 'ORIG_HEAD'),
      join(gitDir, 'FETCH_HEAD'),
      join(gitDir, 'packed-refs'),
      join(gitDir, 'refs', 'heads'),
      join(gitDir, 'logs', 'HEAD'),
      join(gitDir, 'logs', 'refs', 'heads'),
    );
  }

  watcher = chokidar.watch(watchPaths, {
    ignoreInitial: true,
    persistent: true,
  });

  const dispatch = (eventPath: string) => {
    const id = findGitDirForEvent(eventPath);
    if (id === null) return;
    trigger!.schedule(id);
  };

  watcher.on('add', dispatch);
  watcher.on('change', dispatch);
  watcher.on('unlink', dispatch);
  watcher.on('addDir', dispatch);
  watcher.on('unlinkDir', dispatch);

  // Kick off an initial sync for every active repo. Cheap on subsequent
  // boots thanks to the cursor; for newly linked repos this is what makes
  // their history show up immediately.
  for (const r of valid) void trigger.runNow(r.id);

  log.info({ watching: valid.map((r) => r.path) }, 'git-watcher: started');
}

export async function restartGitWatcher(): Promise<void> {
  await startGitWatcher();
}

export async function stopGitWatcher(): Promise<void> {
  if (watcher) {
    await watcher.close();
    watcher = null;
  }
  trigger?.reset();
  gitDirToRepoId = new Map();
}
