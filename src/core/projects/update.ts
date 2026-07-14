import { existsSync, statSync } from 'node:fs';
import { and, eq, sql } from 'drizzle-orm';

import { db, type DbTransaction } from '../db/client';
import {
  browserProfiles,
  directories,
  projectBrowserProfiles,
  projectDirectories,
  projectRepos,
  projects,
  repos,
  urlRules,
} from '../db/schema';
import type {
  Project,
  ProjectBrowserProfileInput,
  UpdateProjectPatch,
  UrlMatchType,
} from '../../shared/types/project';
import {
  invalidateProjectCheckpoints,
  MAX_IDLE_TIMEOUT_SECONDS,
} from '../events/checkpoints';
import { resolveGitRoot } from '../ingest/git/root-resolver';
import { projectExists } from './query';

const URL_MATCH_TYPES: readonly UrlMatchType[] = [
  'exact',
  'prefix',
  'contains',
  'regex',
  'domain',
];

export type UpdateResult = {
  directoriesChanged: boolean;
  reposChanged: boolean;
  browserProfilesChanged: boolean;
};

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function browserProfileExists(id: number): boolean {
  const row = db
    .select({ id: browserProfiles.id })
    .from(browserProfiles)
    .where(eq(browserProfiles.id, id))
    .get();
  return row !== undefined;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function getProjectParams(projectId: number): {
  idleTimeoutSeconds: number;
  trailingDurationSeconds: number;
} {
  const row = db
    .select({
      idleTimeoutSeconds: projects.idleTimeoutSeconds,
      trailingDurationSeconds: projects.trailingDurationSeconds,
    })
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!row) throw new Error('project not found');
  return row;
}

function validate(projectId: number, patch: UpdateProjectPatch): void {
  const errors: string[] = [];

  if ('name' in patch) {
    const name = patch.name;
    if (typeof name !== 'string' || name.trim().length === 0) {
      errors.push('name must be a non-empty string');
    }
  }

  if ('paths' in patch) {
    const paths = patch.paths!;
    if (!Array.isArray(paths)) {
      errors.push('paths must be an array');
    } else {
      const seen = new Set<string>();
      for (const p of paths) {
        if (typeof p !== 'string' || p.trim().length === 0) {
          errors.push(`invalid path: ${JSON.stringify(p)}`);
          continue;
        }
        const trimmed = p.trim();
        if (seen.has(trimmed)) {
          errors.push(`duplicate path: ${trimmed}`);
          continue;
        }
        seen.add(trimmed);
        if (!isDirectory(trimmed)) {
          errors.push(`not a directory: ${trimmed}`);
        }
      }
    }
  }

  if ('browserProfiles' in patch) {
    const bps = patch.browserProfiles!;
    if (!Array.isArray(bps)) {
      errors.push('browserProfiles must be an array');
    } else {
      const seenIds = new Set<number>();
      for (const bp of bps) {
        if (!bp || typeof bp.browserProfileId !== 'number') {
          errors.push('browserProfile entry missing browserProfileId');
          continue;
        }
        if (seenIds.has(bp.browserProfileId)) {
          errors.push(`duplicate browserProfileId: ${bp.browserProfileId}`);
          continue;
        }
        seenIds.add(bp.browserProfileId);
        if (!browserProfileExists(bp.browserProfileId)) {
          errors.push(`browser profile not found: ${bp.browserProfileId}`);
        }
        if (!Array.isArray(bp.rules)) {
          errors.push(
            `rules must be an array for profile ${bp.browserProfileId}`,
          );
          continue;
        }
        for (const r of bp.rules) {
          if (
            !r ||
            typeof r.pattern !== 'string' ||
            r.pattern.trim().length === 0
          ) {
            errors.push('rule pattern must be a non-empty string');
          }
          if (!URL_MATCH_TYPES.includes(r?.matchType)) {
            errors.push(
              `rule matchType must be one of ${URL_MATCH_TYPES.join(', ')}`,
            );
          }
        }
      }
    }
  }

  const updatesIdle = 'idleTimeoutSeconds' in patch;
  const updatesTrailing = 'trailingDurationSeconds' in patch;

  if (updatesIdle) {
    // >= 60 keeps the resolver's minute-coalesced light-events query exact
    // (see projects_idle_timeout_check in db/schema.ts).
    if (
      !isNonNegativeInteger(patch.idleTimeoutSeconds) ||
      patch.idleTimeoutSeconds! < 60
    ) {
      errors.push('idleTimeoutSeconds must be an integer of at least 60');
    } else if (patch.idleTimeoutSeconds! > MAX_IDLE_TIMEOUT_SECONDS) {
      errors.push(
        `idleTimeoutSeconds must not exceed ${MAX_IDLE_TIMEOUT_SECONDS}`,
      );
    }
  }

  if (updatesTrailing && !isNonNegativeInteger(patch.trailingDurationSeconds)) {
    errors.push('trailingDurationSeconds must be a non-negative integer');
  }

  if ('hourlyRateCents' in patch) {
    const v = patch.hourlyRateCents;
    if (v !== null && !isNonNegativeInteger(v)) {
      errors.push('hourlyRateCents must be null or a non-negative integer');
    }
  }

  if (updatesIdle || updatesTrailing) {
    const current = getProjectParams(projectId);
    const effectiveIdle = updatesIdle
      ? patch.idleTimeoutSeconds!
      : current.idleTimeoutSeconds;
    const effectiveTrailing = updatesTrailing
      ? patch.trailingDurationSeconds!
      : current.trailingDurationSeconds;
    if (
      isNonNegativeInteger(effectiveIdle) &&
      isNonNegativeInteger(effectiveTrailing) &&
      effectiveTrailing > effectiveIdle
    ) {
      errors.push('trailingDurationSeconds must not exceed idleTimeoutSeconds');
    }
  }

  if (errors.length > 0) {
    throw new Error(errors.join('; '));
  }
}

function reconcileDirectories(
  tx: DbTransaction,
  projectId: number,
  desiredPaths: string[],
): { changed: boolean; directoryIds: number[] } {
  const current = tx
    .select({ id: directories.id, path: directories.path })
    .from(directories)
    .innerJoin(
      projectDirectories,
      eq(projectDirectories.directoryId, directories.id),
    )
    .where(eq(projectDirectories.projectId, projectId))
    .all();

  const currentByPath = new Map(current.map((d) => [d.path, d.id]));
  const desiredSet = new Set(desiredPaths);
  let changed = false;

  for (const [path, id] of currentByPath) {
    if (!desiredSet.has(path)) {
      tx.delete(projectDirectories)
        .where(
          and(
            eq(projectDirectories.projectId, projectId),
            eq(projectDirectories.directoryId, id),
          ),
        )
        .run();
      changed = true;
    }
  }

  const desiredIds: number[] = [];
  for (const path of desiredPaths) {
    let id = currentByPath.get(path);
    if (id === undefined) {
      tx.insert(directories).values({ path }).onConflictDoNothing().run();
      const row = tx
        .select({ id: directories.id })
        .from(directories)
        .where(eq(directories.path, path))
        .get();
      id = row!.id;
      tx.insert(projectDirectories)
        .values({ projectId, directoryId: id })
        .onConflictDoNothing()
        .run();
      changed = true;
    }
    desiredIds.push(id);
  }

  return { changed, directoryIds: desiredIds };
}

function reconcileRepos(
  tx: DbTransaction,
  projectId: number,
  paths: string[],
): boolean {
  const current = tx
    .select({ id: repos.id, path: repos.path })
    .from(repos)
    .innerJoin(projectRepos, eq(projectRepos.repoId, repos.id))
    .where(eq(projectRepos.projectId, projectId))
    .all();
  const currentByPath = new Map(current.map((r) => [r.path, r.id]));

  const desiredRoots = new Set<string>();
  for (const p of paths) {
    const root = resolveGitRoot(p);
    if (root && isDirectory(root) && existsSync(`${root}/.git`)) {
      desiredRoots.add(root);
    }
  }

  let changed = false;

  for (const [path, id] of currentByPath) {
    if (!desiredRoots.has(path)) {
      tx.delete(projectRepos)
        .where(
          and(
            eq(projectRepos.projectId, projectId),
            eq(projectRepos.repoId, id),
          ),
        )
        .run();
      changed = true;
    }
  }

  for (const root of desiredRoots) {
    if (currentByPath.has(root)) continue;
    tx.insert(repos).values({ path: root }).onConflictDoNothing().run();
    const row = tx
      .select({ id: repos.id })
      .from(repos)
      .where(eq(repos.path, root))
      .get();
    const repoId = row!.id;
    tx.insert(projectRepos)
      .values({ projectId, repoId })
      .onConflictDoNothing()
      .run();
    changed = true;
  }

  return changed;
}

// Order-insensitive rule-set fingerprint; attribution only cares which
// (pattern, matchType) pairs exist, not their display order.
function ruleFingerprint(
  rules: { pattern: string; matchType: string }[],
): string {
  return JSON.stringify(
    rules.map((r) => [r.pattern.trim(), r.matchType]).sort(),
  );
}

type BrowserProfileReconcileResult = {
  watcherSourcesChanged: boolean;
  attributionChanged: boolean;
};

function reconcileBrowserProfiles(
  tx: DbTransaction,
  projectId: number,
  desired: ProjectBrowserProfileInput[],
): BrowserProfileReconcileResult {
  const current = tx
    .select()
    .from(projectBrowserProfiles)
    .where(eq(projectBrowserProfiles.projectId, projectId))
    .all();
  const currentByBpId = new Map(current.map((p) => [p.browserProfileId, p]));
  const desiredBpIds = new Set(desired.map((d) => d.browserProfileId));

  let watcherSourcesChanged = false;
  let attributionChanged = false;

  for (const [bpId, row] of currentByBpId) {
    if (!desiredBpIds.has(bpId)) {
      tx.delete(projectBrowserProfiles)
        .where(eq(projectBrowserProfiles.id, row.id))
        .run();
      watcherSourcesChanged = true;
      attributionChanged = true;
    }
  }

  for (const entry of desired) {
    let pbp = currentByBpId.get(entry.browserProfileId);
    if (!pbp) {
      const inserted = tx
        .insert(projectBrowserProfiles)
        .values({ projectId, browserProfileId: entry.browserProfileId })
        .returning({ id: projectBrowserProfiles.id })
        .get();
      pbp = {
        id: inserted!.id,
        projectId,
        browserProfileId: entry.browserProfileId,
      };
      watcherSourcesChanged = true;
      attributionChanged = true;
    }

    const existingRules = tx
      .select({ pattern: urlRules.pattern, matchType: urlRules.matchType })
      .from(urlRules)
      .where(eq(urlRules.projectBrowserProfileId, pbp.id))
      .all();
    if (ruleFingerprint(existingRules) !== ruleFingerprint(entry.rules)) {
      attributionChanged = true;
    }

    tx.delete(urlRules)
      .where(eq(urlRules.projectBrowserProfileId, pbp.id))
      .run();
    for (const rule of entry.rules) {
      tx.insert(urlRules)
        .values({
          projectBrowserProfileId: pbp.id,
          pattern: rule.pattern.trim(),
          matchType: rule.matchType,
        })
        .run();
    }
  }

  return { watcherSourcesChanged, attributionChanged };
}

export function updateProject(
  projectId: number,
  patch: UpdateProjectPatch,
): UpdateResult {
  if (!projectExists(projectId)) throw new Error('project not found');
  validate(projectId, patch);

  const result: UpdateResult = {
    directoriesChanged: false,
    reposChanged: false,
    browserProfilesChanged: false,
  };

  const touchesParams =
    'idleTimeoutSeconds' in patch || 'trailingDurationSeconds' in patch;
  const before = touchesParams ? getProjectParams(projectId) : null;
  const paramsChanged =
    before !== null &&
    (('idleTimeoutSeconds' in patch &&
      patch.idleTimeoutSeconds !== before.idleTimeoutSeconds) ||
      ('trailingDurationSeconds' in patch &&
        patch.trailingDurationSeconds !== before.trailingDurationSeconds));

  let attributionChanged = false;

  db.transaction((tx) => {
    if ('name' in patch) {
      tx.update(projects)
        .set({ name: patch.name!.trim() })
        .where(eq(projects.id, projectId))
        .run();
    }

    if ('paths' in patch) {
      const trimmed = patch.paths!.map((p) => p.trim());
      const { changed: dirChanged } = reconcileDirectories(
        tx,
        projectId,
        trimmed,
      );
      result.directoriesChanged = dirChanged;
      result.reposChanged = reconcileRepos(tx, projectId, trimmed);
    }

    if ('browserProfiles' in patch) {
      const bp = reconcileBrowserProfiles(
        tx,
        projectId,
        patch.browserProfiles!,
      );
      result.browserProfilesChanged = bp.watcherSourcesChanged;
      attributionChanged = bp.attributionChanged;
    }

    if ('idleTimeoutSeconds' in patch) {
      tx.update(projects)
        .set({ idleTimeoutSeconds: patch.idleTimeoutSeconds! })
        .where(eq(projects.id, projectId))
        .run();
    }

    if ('trailingDurationSeconds' in patch) {
      tx.update(projects)
        .set({ trailingDurationSeconds: patch.trailingDurationSeconds! })
        .where(eq(projects.id, projectId))
        .run();
    }

    if ('hourlyRateCents' in patch) {
      tx.update(projects)
        .set({ hourlyRateCents: patch.hourlyRateCents ?? null })
        .where(eq(projects.id, projectId))
        .run();
    }

    // Param changes alter every month's derivation; link/unlink and rule
    // edits can change which events are attributed in any month. Either way
    // the cached month totals are unsafe — drop them all (recomputed lazily).
    if (
      paramsChanged ||
      attributionChanged ||
      result.directoriesChanged ||
      result.reposChanged ||
      result.browserProfilesChanged
    ) {
      invalidateProjectCheckpoints(projectId, tx);
    }

    tx.update(projects)
      .set({ lastUpdatedAt: sql`(datetime('now'))` })
      .where(eq(projects.id, projectId))
      .run();
  });

  return result;
}

export function createProject(name: string): { project: Project } {
  const trimmed = name?.trim();
  if (!trimmed) throw new Error('name is required');
  const inserted = db
    .insert(projects)
    .values({ name: trimmed })
    .returning({
      id: projects.id,
      name: projects.name,
      lastUpdatedAt: projects.lastUpdatedAt,
    })
    .get();
  return { project: inserted satisfies Project };
}

export function deleteProject(projectId: number): { deleted: number } {
  const result = db.delete(projects).where(eq(projects.id, projectId)).run();
  if (result.changes === 0) throw new Error('project not found');
  return { deleted: result.changes };
}
