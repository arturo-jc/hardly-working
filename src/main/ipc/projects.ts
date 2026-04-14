import { ipcMain } from 'electron';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

import {
  db,
  type BrowserProfileRow,
  type DirectoryRow,
  type ProjectBrowserProfileRow,
  type ProjectRow,
  type RepoRow,
  type UrlRuleRow,
} from '../db';
import { IPC, type LogKind } from '../../shared/ipc';
import { restartBrowserWatcher } from '../services/browser-watcher.service';
import { restartFileWatcher } from '../services/file-watcher.service';
import { restartGitWatcher } from '../services/git-watcher.service';

const URL_MATCH_TYPES = ['exact', 'prefix', 'contains', 'regex', 'domain'] as const;

function isValidDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isValidRepo(path: string): boolean {
  if (!isValidDirectory(path)) return false;
  return existsSync(join(path, '.git'));
}

function isValidBrowserProfile(path: string): boolean {
  if (!isValidDirectory(path)) return false;
  return existsSync(join(path, 'History'));
}

function bumpProjectUpdated(projectId: number): void {
  db.prepare(`UPDATE projects SET last_updated_at = datetime('now') WHERE id = ?`).run(projectId);
}

function getProject(projectId: number): ProjectRow | undefined {
  return db
    .prepare<[number], ProjectRow>(`SELECT * FROM projects WHERE id = ?`)
    .get(projectId);
}

function getProjectDetails(projectId: number) {
  const project = getProject(projectId);
  if (!project) return null;

  const directories = db
    .prepare<[number], DirectoryRow>(
      `SELECT d.id, d.path, d.created_at
         FROM directories d
         JOIN project_directories pd ON pd.directory_id = d.id
        WHERE pd.project_id = ?
        ORDER BY d.path`,
    )
    .all(projectId);

  const repos = db
    .prepare<[number], RepoRow>(
      `SELECT r.id, r.path, r.created_at, r.sync_cursor, r.last_synced_at
         FROM repos r
         JOIN project_repos pr ON pr.repo_id = r.id
        WHERE pr.project_id = ?
        ORDER BY r.path`,
    )
    .all(projectId);

  const profilesRaw = db
    .prepare<[number], ProjectBrowserProfileRow & BrowserProfileRow>(
      `SELECT pbp.id          AS id,
              pbp.project_id  AS project_id,
              bp.id           AS browser_profile_id,
              bp.name         AS name,
              bp.path         AS path,
              bp.created_at   AS created_at,
              bp.sync_cursor  AS sync_cursor,
              bp.last_synced_at AS last_synced_at
         FROM project_browser_profiles pbp
         JOIN browser_profiles bp ON bp.id = pbp.browser_profile_id
        WHERE pbp.project_id = ?
        ORDER BY bp.name`,
    )
    .all(projectId);

  const urlRulesByPbp = new Map<number, UrlRuleRow[]>();
  if (profilesRaw.length > 0) {
    const placeholders = profilesRaw.map(() => '?').join(',');
    const rules = db
      .prepare<number[], UrlRuleRow>(
        `SELECT id, project_browser_profile_id, pattern, match_type, created_at
           FROM url_rules
          WHERE project_browser_profile_id IN (${placeholders})
          ORDER BY created_at`,
      )
      .all(...profilesRaw.map((p) => p.id));
    for (const r of rules) {
      const list = urlRulesByPbp.get(r.project_browser_profile_id) ?? [];
      list.push(r);
      urlRulesByPbp.set(r.project_browser_profile_id, list);
    }
  }

  const browser_profiles = profilesRaw.map((p) => ({
    id: p.id,
    browser_profile: {
      id: p.browser_profile_id,
      name: p.name,
      path: p.path,
      created_at: p.created_at,
      sync_cursor: p.sync_cursor,
      last_synced_at: p.last_synced_at,
    },
    url_rules: urlRulesByPbp.get(p.id) ?? [],
  }));

  return { project, directories, repos, browser_profiles };
}

// ── Register handlers ───────────────────────────────────────────────────

// ── projects ──

ipcMain.handle(IPC.PROJECTS_LIST, () => {
  const projects = db
    .prepare<[], ProjectRow>(`SELECT * FROM projects ORDER BY last_updated_at DESC`)
    .all();
  return { projects };
});

ipcMain.handle(IPC.PROJECTS_CREATE, (_event, name: string) => {
  const trimmed = name?.trim();
  if (!trimmed) throw new Error('name is required');
  const result = db.prepare(`INSERT INTO projects (name) VALUES (?)`).run(trimmed);
  const project = getProject(Number(result.lastInsertRowid))!;
  return { project };
});

ipcMain.handle(IPC.PROJECTS_GET, (_event, projectId: number) => {
  const details = getProjectDetails(projectId);
  if (!details) throw new Error('project not found');
  return details;
});

ipcMain.handle(IPC.PROJECTS_DELETE, async (_event, projectId: number) => {
  const result = db.prepare(`DELETE FROM projects WHERE id = ?`).run(projectId);
  if (result.changes === 0) throw new Error('project not found');
  await restartFileWatcher();
  await restartGitWatcher();
  await restartBrowserWatcher();
  return { deleted: result.changes };
});

// ── directories ──

ipcMain.handle(IPC.DIRECTORIES_ADD, async (_event, projectId: number, path: string) => {
  const trimmed = path?.trim();
  if (!trimmed) throw new Error('path is required');
  if (!getProject(projectId)) throw new Error('project not found');
  if (!isValidDirectory(trimmed)) {
    throw new Error('path is not a directory or does not exist');
  }

  const directory = db.transaction((p: string): DirectoryRow => {
    db.prepare(`INSERT OR IGNORE INTO directories (path) VALUES (?)`).run(p);
    const dir = db
      .prepare<[string], DirectoryRow>(`SELECT * FROM directories WHERE path = ?`)
      .get(p)!;
    db.prepare(
      `INSERT OR IGNORE INTO project_directories (project_id, directory_id) VALUES (?, ?)`,
    ).run(projectId, dir.id);
    return dir;
  })(trimmed);

  bumpProjectUpdated(projectId);
  await restartFileWatcher();
  return { directory };
});

ipcMain.handle(
  IPC.DIRECTORIES_REMOVE,
  async (_event, projectId: number, directoryId: number) => {
    const del = db
      .prepare(`DELETE FROM project_directories WHERE project_id = ? AND directory_id = ?`)
      .run(projectId, directoryId);

    if (del.changes === 0) throw new Error('project_directory not found');
    bumpProjectUpdated(projectId);
    await restartFileWatcher();
    return { deleted: del.changes };
  },
);

// ── repos ──

ipcMain.handle(IPC.REPOS_ADD, async (_event, projectId: number, path: string) => {
  const trimmed = path?.trim();
  if (!trimmed) throw new Error('path is required');
  if (!getProject(projectId)) throw new Error('project not found');
  if (!isValidRepo(trimmed)) {
    throw new Error('path is not a git repository (no .git directory found)');
  }

  const repo = db.transaction((p: string): RepoRow => {
    db.prepare(`INSERT OR IGNORE INTO repos (path) VALUES (?)`).run(p);
    const r = db.prepare<[string], RepoRow>(`SELECT * FROM repos WHERE path = ?`).get(p)!;
    db.prepare(
      `INSERT OR IGNORE INTO project_repos (project_id, repo_id) VALUES (?, ?)`,
    ).run(projectId, r.id);
    return r;
  })(trimmed);

  bumpProjectUpdated(projectId);
  await restartGitWatcher();
  return { repo };
});

ipcMain.handle(IPC.REPOS_REMOVE, async (_event, projectId: number, repoId: number) => {
  const del = db
    .prepare(`DELETE FROM project_repos WHERE project_id = ? AND repo_id = ?`)
    .run(projectId, repoId);

  if (del.changes === 0) throw new Error('project_repo not found');
  bumpProjectUpdated(projectId);
  await restartGitWatcher();
  return { deleted: del.changes };
});

// ── browser profiles ──

ipcMain.handle(
  IPC.BROWSER_PROFILES_ADD,
  async (_event, projectId: number, name: string, path: string) => {
    const trimmedName = name?.trim();
    const trimmedPath = path?.trim();
    if (!trimmedName) throw new Error('name is required');
    if (!trimmedPath) throw new Error('path is required');
    if (!getProject(projectId)) throw new Error('project not found');
    if (!isValidBrowserProfile(trimmedPath)) {
      throw new Error('path is not a Chrome profile directory (no History file found)');
    }

    const result = db.transaction(() => {
      db.prepare(`INSERT OR IGNORE INTO browser_profiles (name, path) VALUES (?, ?)`).run(
        trimmedName,
        trimmedPath,
      );
      const bp = db
        .prepare<[string], BrowserProfileRow>(`SELECT * FROM browser_profiles WHERE path = ?`)
        .get(trimmedPath)!;
      db.prepare(
        `INSERT OR IGNORE INTO project_browser_profiles (project_id, browser_profile_id)
         VALUES (?, ?)`,
      ).run(projectId, bp.id);
      const pbp = db
        .prepare<[number, number], ProjectBrowserProfileRow>(
          `SELECT * FROM project_browser_profiles
            WHERE project_id = ? AND browser_profile_id = ?`,
        )
        .get(projectId, bp.id)!;
      return { browser_profile: bp, project_browser_profile: pbp };
    })();

    bumpProjectUpdated(projectId);
    await restartBrowserWatcher();
    return {
      id: result.project_browser_profile.id,
      browser_profile: result.browser_profile,
      url_rules: [] as UrlRuleRow[],
    };
  },
);

ipcMain.handle(
  IPC.BROWSER_PROFILES_REMOVE,
  async (_event, projectId: number, pbpId: number) => {
    const del = db
      .prepare(
        `DELETE FROM project_browser_profiles WHERE id = ? AND project_id = ?`,
      )
      .run(pbpId, projectId);

    if (del.changes === 0) throw new Error('project_browser_profile not found');
    bumpProjectUpdated(projectId);
    await restartBrowserWatcher();
    return { deleted: del.changes };
  },
);

// ── url rules ──

ipcMain.handle(
  IPC.URL_RULES_ADD,
  (
    _event,
    projectId: number,
    pbpId: number,
    pattern: string,
    matchType: string,
  ) => {
    const trimmedPattern = pattern?.trim();
    if (!trimmedPattern) throw new Error('pattern is required');
    if (!matchType || !(URL_MATCH_TYPES as readonly string[]).includes(matchType)) {
      throw new Error(`match_type must be one of: ${URL_MATCH_TYPES.join(', ')}`);
    }

    const owns = db
      .prepare<[number, number], { c: number }>(
        `SELECT COUNT(*) AS c FROM project_browser_profiles WHERE id = ? AND project_id = ?`,
      )
      .get(pbpId, projectId)!;
    if (owns.c === 0) throw new Error('project_browser_profile not found');

    const result = db
      .prepare(
        `INSERT INTO url_rules (project_browser_profile_id, pattern, match_type) VALUES (?, ?, ?)`,
      )
      .run(pbpId, trimmedPattern, matchType);
    const rule = db
      .prepare<[number], UrlRuleRow>(`SELECT * FROM url_rules WHERE id = ?`)
      .get(Number(result.lastInsertRowid))!;
    bumpProjectUpdated(projectId);
    return { url_rule: rule };
  },
);

ipcMain.handle(IPC.URL_RULES_REMOVE, (_event, projectId: number, urlRuleId: number) => {
  const owns = db
    .prepare<[number, number], { c: number }>(
      `SELECT COUNT(*) AS c
         FROM url_rules ur
         JOIN project_browser_profiles pbp ON pbp.id = ur.project_browser_profile_id
        WHERE ur.id = ? AND pbp.project_id = ?`,
    )
    .get(urlRuleId, projectId)!;
  if (owns.c === 0) throw new Error('url_rule not found');

  const del = db.prepare(`DELETE FROM url_rules WHERE id = ?`).run(urlRuleId);
  bumpProjectUpdated(projectId);
  return { deleted: del.changes };
});

// ── logs ──

type UnifiedRow = {
  id: number;
  kind: LogKind;
  time: string;
  payload: string;
};

ipcMain.handle(
  IPC.LOGS_QUERY,
  (
    _event,
    projectId: number,
    filters: { kinds?: LogKind[]; start?: string; end?: string; page?: number; pageSize?: number },
  ) => {
    if (!getProject(projectId)) throw new Error('project not found');

    const q = filters ?? {};
    const hasFilter = q.kinds && q.kinds.length > 0;
    const wantFile = !hasFilter || q.kinds!.includes('file_change');
    const wantVisit = !hasFilter || q.kinds!.includes('website_visit');
    const wantCommit = !hasFilter || q.kinds!.includes('commit');

    const parts: string[] = [];
    const params: unknown[] = [];

    if (wantFile) {
      const where: string[] = ['pfc.project_id = ?'];
      params.push(projectId);
      if (q.start) {
        where.push('fc.time >= ?');
        params.push(q.start);
      }
      if (q.end) {
        where.push('fc.time <= ?');
        params.push(q.end);
      }
      parts.push(
        `SELECT fc.id AS id, 'file_change' AS kind, fc.time AS time,
                json_object('changeType', fc.change_type, 'filename', fc.filename,
                            'filepath', fc.filepath, 'directory', d.path,
                            'directoryId', fc.directory_id, 'extra', json(fc.extra)) AS payload
           FROM project_file_changes pfc
           JOIN file_changes fc ON fc.id = pfc.file_change_id
           JOIN directories d   ON d.id = fc.directory_id
          WHERE ${where.join(' AND ')}`,
      );
    }

    if (wantVisit) {
      const where: string[] = ['pwv.project_id = ?'];
      params.push(projectId);
      if (q.start) {
        where.push('wv.time >= ?');
        params.push(q.start);
      }
      if (q.end) {
        where.push('wv.time <= ?');
        params.push(q.end);
      }
      parts.push(
        `SELECT wv.id AS id, 'website_visit' AS kind, wv.time AS time,
                json_object('name', wv.name, 'url', wv.url,
                            'browserProfile', bp.name, 'browserProfileId', wv.browser_profile_id,
                            'extra', json(wv.extra)) AS payload
           FROM project_website_visits pwv
           JOIN website_visits wv  ON wv.id = pwv.website_visit_id
           JOIN browser_profiles bp ON bp.id = wv.browser_profile_id
          WHERE ${where.join(' AND ')}`,
      );
    }

    if (wantCommit) {
      const where: string[] = ['pc.project_id = ?'];
      params.push(projectId);
      if (q.start) {
        where.push('c.time >= ?');
        params.push(q.start);
      }
      if (q.end) {
        where.push('c.time <= ?');
        params.push(q.end);
      }
      parts.push(
        `SELECT c.id AS id, 'commit' AS kind, c.time AS time,
                json_object('hash', c.hash, 'message', c.message,
                            'description', c.description, 'repo', r.path,
                            'repoId', c.repo_id, 'extra', json(c.extra)) AS payload
           FROM project_commits pc
           JOIN commits c ON c.id = pc.commit_id
           JOIN repos r   ON r.id = c.repo_id
          WHERE ${where.join(' AND ')}`,
      );
    }

    const sql =
      parts.length === 0
        ? `SELECT NULL AS id, NULL AS kind, NULL AS time, NULL AS payload WHERE 0`
        : parts.join(' UNION ALL ');

    const page = Math.max(1, parseInt(String(q.page ?? '1'), 10) || 1);
    const pageSize = Math.min(500, Math.max(1, parseInt(String(q.pageSize ?? '50'), 10) || 50));
    const offset = (page - 1) * pageSize;

    const countSql = `SELECT COUNT(*) AS c FROM (${sql})`;
    const total = (db.prepare(countSql).get(...params) as { c: number }).c;

    const dataSql = `${sql} ORDER BY time DESC LIMIT ? OFFSET ?`;
    const rows = db.prepare(dataSql).all(...params, pageSize, offset) as UnifiedRow[];

    return {
      total,
      page,
      pageSize,
      rows: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        time: r.time,
        ...JSON.parse(r.payload),
      })),
    };
  },
);

ipcMain.handle(
  IPC.LOGS_DELETE_ATTRIBUTION,
  (_event, projectId: number, id: number, kind: LogKind) => {
    let table: string;
    let column: string;
    if (kind === 'file_change') {
      table = 'project_file_changes';
      column = 'file_change_id';
    } else if (kind === 'website_visit') {
      table = 'project_website_visits';
      column = 'website_visit_id';
    } else if (kind === 'commit') {
      table = 'project_commits';
      column = 'commit_id';
    } else {
      throw new Error('invalid kind');
    }

    const del = db
      .prepare(`DELETE FROM ${table} WHERE project_id = ? AND ${column} = ?`)
      .run(projectId, id);
    return { deleted: del.changes };
  },
);
