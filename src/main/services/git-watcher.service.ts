import chokidar, { type FSWatcher } from 'chokidar';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';

import { db } from '../../core/db/client';
import { projectRepos, repos } from '../../core/db/schema';
import type { Logger } from '../../shared/logger';
import { SyncTrigger } from '../lib/sync-trigger';
import { syncRepo } from './git-sync.service';

let watcher: FSWatcher | null = null;
let log: Logger | null = null;
let trigger: SyncTrigger | null = null;

let gitDirToRepoId = new Map<string, number>();
let watchedRepos: string[] = [];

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
  return db
    .selectDistinct({ id: repos.id, path: repos.path })
    .from(repos)
    .innerJoin(projectRepos, eq(projectRepos.repoId, repos.id))
    .all();
}

function findGitDirForEvent(eventPath: string): number | null {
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

export function initGitWatcher(logger: Logger): void {
  log = logger;
  trigger = new SyncTrigger({
    name: 'git-watcher',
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
  watchedRepos = [];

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
  watchedRepos = valid.map((r) => r.path);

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
  watchedRepos = [];
}

export function getGitWatcherStatus(): {
  initialized: boolean;
  running: boolean;
  watching: string[];
} {
  return {
    initialized: log !== null && trigger !== null,
    running: watcher !== null,
    watching: [...watchedRepos],
  };
}
