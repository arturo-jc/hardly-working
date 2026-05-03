import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';

import {
  db,
  type DirectoryRow,
  type ProjectBrowserProfileRow,
  type RepoRow,
} from '../db';
import type { UrlMatchType } from '../../shared/ipc';

export type UrlRuleInput = { pattern: string; match_type: UrlMatchType };
export type ProjectBrowserProfileInput = {
  browserProfileId: number;
  rules: UrlRuleInput[];
};
export type UpdateProjectPatch = {
  name?: string;
  paths?: string[];
  browserProfiles?: ProjectBrowserProfileInput[];
  idleTimeoutSeconds?: number;
  trailingDurationSeconds?: number;
  hourlyRateCents?: number | null;
};

const MAX_IDLE_TIMEOUT_SECONDS = 14400;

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

function resolveGitRoot(path: string): string | null {
  try {
    const out = execFileSync('git', ['-C', path, 'rev-parse', '--show-toplevel'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString('utf8')
      .trim();
    return out || null;
  } catch {
    return null;
  }
}

function projectExists(projectId: number): boolean {
  return (
    db
      .prepare<[number], { c: number }>(`SELECT COUNT(*) AS c FROM projects WHERE id = ?`)
      .get(projectId)!.c > 0
  );
}

function browserProfileExists(id: number): boolean {
  return (
    db
      .prepare<[number], { c: number }>(
        `SELECT COUNT(*) AS c FROM browser_profiles WHERE id = ?`,
      )
      .get(id)!.c > 0
  );
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function getProjectParams(
  projectId: number,
): { idle_timeout_seconds: number; trailing_duration_seconds: number } {
  const row = db
    .prepare<
      [number],
      { idle_timeout_seconds: number; trailing_duration_seconds: number }
    >(
      `SELECT idle_timeout_seconds, trailing_duration_seconds
         FROM projects
        WHERE id = ?`,
    )
    .get(projectId);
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
          errors.push(`rules must be an array for profile ${bp.browserProfileId}`);
          continue;
        }
        for (const r of bp.rules) {
          if (!r || typeof r.pattern !== 'string' || r.pattern.trim().length === 0) {
            errors.push('rule pattern must be a non-empty string');
          }
          if (!URL_MATCH_TYPES.includes(r?.match_type)) {
            errors.push(
              `rule match_type must be one of ${URL_MATCH_TYPES.join(', ')}`,
            );
          }
        }
      }
    }
  }

  const updatesIdle = 'idleTimeoutSeconds' in patch;
  const updatesTrailing = 'trailingDurationSeconds' in patch;

  if (updatesIdle) {
    if (!isNonNegativeInteger(patch.idleTimeoutSeconds) || patch.idleTimeoutSeconds! < 1) {
      errors.push('idleTimeoutSeconds must be a positive integer');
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
      : current.idle_timeout_seconds;
    const effectiveTrailing = updatesTrailing
      ? patch.trailingDurationSeconds!
      : current.trailing_duration_seconds;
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
  projectId: number,
  desiredPaths: string[],
): { changed: boolean; directoryIds: number[] } {
  const current = db
    .prepare<[number], DirectoryRow>(
      `SELECT d.id, d.path, d.created_at
         FROM directories d
         JOIN project_directories pd ON pd.directory_id = d.id
        WHERE pd.project_id = ?`,
    )
    .all(projectId);

  const currentByPath = new Map(current.map((d) => [d.path, d.id]));
  const desiredSet = new Set(desiredPaths);
  let changed = false;

  for (const [path, id] of currentByPath) {
    if (!desiredSet.has(path)) {
      db.prepare(
        `DELETE FROM project_directories WHERE project_id = ? AND directory_id = ?`,
      ).run(projectId, id);
      changed = true;
    }
  }

  const desiredIds: number[] = [];
  for (const path of desiredPaths) {
    let id = currentByPath.get(path);
    if (id === undefined) {
      db.prepare(`INSERT OR IGNORE INTO directories (path) VALUES (?)`).run(path);
      id = db
        .prepare<[string], { id: number }>(`SELECT id FROM directories WHERE path = ?`)
        .get(path)!.id;
      db.prepare(
        `INSERT OR IGNORE INTO project_directories (project_id, directory_id) VALUES (?, ?)`,
      ).run(projectId, id);
      changed = true;
    }
    desiredIds.push(id);
  }

  return { changed, directoryIds: desiredIds };
}

function reconcileRepos(projectId: number, paths: string[]): boolean {
  const current = db
    .prepare<[number], RepoRow>(
      `SELECT r.id, r.path, r.created_at, r.sync_cursor, r.last_synced_at
         FROM repos r
         JOIN project_repos pr ON pr.repo_id = r.id
        WHERE pr.project_id = ?`,
    )
    .all(projectId);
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
      db.prepare(`DELETE FROM project_repos WHERE project_id = ? AND repo_id = ?`).run(
        projectId,
        id,
      );
      changed = true;
    }
  }

  for (const root of desiredRoots) {
    if (currentByPath.has(root)) continue;
    db.prepare(`INSERT OR IGNORE INTO repos (path) VALUES (?)`).run(root);
    const repoId = db
      .prepare<[string], { id: number }>(`SELECT id FROM repos WHERE path = ?`)
      .get(root)!.id;
    db.prepare(
      `INSERT OR IGNORE INTO project_repos (project_id, repo_id) VALUES (?, ?)`,
    ).run(projectId, repoId);
    changed = true;
  }

  return changed;
}

function reconcileBrowserProfiles(
  projectId: number,
  desired: ProjectBrowserProfileInput[],
): boolean {
  const current = db
    .prepare<[number], ProjectBrowserProfileRow>(
      `SELECT * FROM project_browser_profiles WHERE project_id = ?`,
    )
    .all(projectId);
  const currentByBpId = new Map(current.map((p) => [p.browser_profile_id, p]));
  const desiredBpIds = new Set(desired.map((d) => d.browserProfileId));

  let changed = false;

  for (const [bpId, row] of currentByBpId) {
    if (!desiredBpIds.has(bpId)) {
      db.prepare(`DELETE FROM project_browser_profiles WHERE id = ?`).run(row.id);
      changed = true;
    }
  }

  for (const entry of desired) {
    let pbp = currentByBpId.get(entry.browserProfileId);
    if (!pbp) {
      const result = db
        .prepare(
          `INSERT INTO project_browser_profiles (project_id, browser_profile_id)
           VALUES (?, ?)`,
        )
        .run(projectId, entry.browserProfileId);
      pbp = {
        id: Number(result.lastInsertRowid),
        project_id: projectId,
        browser_profile_id: entry.browserProfileId,
      };
      changed = true;
    }

    db.prepare(`DELETE FROM url_rules WHERE project_browser_profile_id = ?`).run(pbp.id);
    for (const rule of entry.rules) {
      db.prepare(
        `INSERT INTO url_rules (project_browser_profile_id, pattern, match_type)
         VALUES (?, ?, ?)`,
      ).run(pbp.id, rule.pattern.trim(), rule.match_type);
    }
    changed = true;
  }

  return changed;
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

  db.transaction(() => {
    if ('name' in patch) {
      db.prepare(`UPDATE projects SET name = ? WHERE id = ?`).run(
        patch.name!.trim(),
        projectId,
      );
    }

    if ('paths' in patch) {
      const trimmed = patch.paths!.map((p) => p.trim());
      const { changed: dirChanged } = reconcileDirectories(projectId, trimmed);
      result.directoriesChanged = dirChanged;
      result.reposChanged = reconcileRepos(projectId, trimmed);
    }

    if ('browserProfiles' in patch) {
      result.browserProfilesChanged = reconcileBrowserProfiles(
        projectId,
        patch.browserProfiles!,
      );
    }

    if ('idleTimeoutSeconds' in patch) {
      db.prepare(
        `UPDATE projects SET idle_timeout_seconds = ? WHERE id = ?`,
      ).run(patch.idleTimeoutSeconds!, projectId);
    }

    if ('trailingDurationSeconds' in patch) {
      db.prepare(
        `UPDATE projects SET trailing_duration_seconds = ? WHERE id = ?`,
      ).run(patch.trailingDurationSeconds!, projectId);
    }

    if ('hourlyRateCents' in patch) {
      db.prepare(`UPDATE projects SET hourly_rate_cents = ? WHERE id = ?`).run(
        patch.hourlyRateCents ?? null,
        projectId,
      );
    }

    db.prepare(`UPDATE projects SET last_updated_at = datetime('now') WHERE id = ?`).run(
      projectId,
    );
  })();

  return result;
}
