import { ipcMain } from 'electron';
import { readdir } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';

import {
  db,
  type BrowserProfileRow,
  type DirectoryRow,
  type ProjectBrowserProfileRow,
  type ProjectRow,
  type RepoRow,
  type UrlRuleRow,
} from '../db';
import {
  IPC,
  type EventAttributionRef,
  type EventKind,
  type FilePathFilter,
  type FileChangeType,
  type Project,
  type UrlRuleInput,
} from '../../shared/ipc';
import {
  buildFilePathIncludePrefilter,
  makeFilePathPredicate,
} from '../lib/filepath-matcher';
import { makeUrlPredicate } from '../lib/url-matcher';
import { discoverBrowserProfiles } from '../services/browser-profile-discovery.service';
import { restartBrowserWatcher } from '../services/browser-watcher.service';
import { restartFileWatcher } from '../services/file-watcher.service';
import { restartGitWatcher } from '../services/git-watcher.service';
import {
  updateProject,
  type UpdateProjectPatch,
} from '../services/project-update.service';

function getProject(projectId: number): ProjectRow | undefined {
  return db
    .prepare<[number], ProjectRow>(`SELECT * FROM projects WHERE id = ?`)
    .get(projectId);
}

function parsePathSuggestionQuery(
  query: string,
): { parentDir: string; partialSegment: string } | null {
  if (!query || !isAbsolute(query)) return null;

  if (query.endsWith('/')) {
    const trimmed = query.replace(/\/+$/, '');
    return {
      parentDir: trimmed === '' ? '/' : trimmed,
      partialSegment: '',
    };
  }

  return {
    parentDir: dirname(query),
    partialSegment: basename(query),
  };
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

  const {
    hourly_rate_cents: hourlyRateCents,
    currency_code: currencyCode,
    ...projectRest
  } = project;
  return {
    ...projectRest,
    hourlyRateCents,
    currencyCode,
    directories,
    repos,
    browser_profiles,
  };
}

// ── projects ──────────────────────────────────────────────────────────

ipcMain.handle(IPC.PROJECTS_LIST, () => {
  const projects = db
    .prepare<[], Project>(
      `SELECT id, name, last_updated_at FROM projects ORDER BY last_updated_at DESC`,
    )
    .all();
  return { projects };
});

ipcMain.handle(IPC.PROJECTS_CREATE, (_event, name: string) => {
  const trimmed = name?.trim();
  if (!trimmed) throw new Error('name is required');
  const result = db.prepare(`INSERT INTO projects (name) VALUES (?)`).run(trimmed);
  const row = getProject(Number(result.lastInsertRowid))!;
  const project: Project = {
    id: row.id,
    name: row.name,
    last_updated_at: row.last_updated_at,
  };
  return { project };
});

ipcMain.handle(IPC.PROJECTS_GET, (_event, projectId: number) => {
  const details = getProjectDetails(projectId);
  if (!details) throw new Error('project not found');
  return details;
});

ipcMain.handle(
  IPC.PROJECTS_UPDATE,
  async (_event, projectId: number, patch: UpdateProjectPatch) => {
    const result = updateProject(projectId, patch);

    if (result.directoriesChanged) await restartFileWatcher();
    if (result.reposChanged) await restartGitWatcher();
    if (result.browserProfilesChanged) await restartBrowserWatcher();

    const details = getProjectDetails(projectId);
    if (!details) throw new Error('project not found');
    return details;
  },
);

ipcMain.handle(IPC.PROJECTS_DELETE, async (_event, projectId: number) => {
  const result = db.prepare(`DELETE FROM projects WHERE id = ?`).run(projectId);
  if (result.changes === 0) throw new Error('project not found');
  await restartFileWatcher();
  await restartGitWatcher();
  await restartBrowserWatcher();
  return { deleted: result.changes };
});

ipcMain.handle(IPC.PROJECTS_SUGGEST_PATHS, async (_event, query: string) => {
  const parsed = parsePathSuggestionQuery(query);
  if (!parsed) return { paths: [] };

  try {
    const partialSegmentLower = parsed.partialSegment.toLocaleLowerCase();
    const entries = await readdir(parsed.parentDir, { withFileTypes: true });
    const paths = entries
      .filter((entry) => entry.isDirectory())
      .filter((entry) => entry.name.toLocaleLowerCase().startsWith(partialSegmentLower))
      .map((entry) => join(parsed.parentDir, entry.name))
      .sort(
        (a, b) =>
          a.localeCompare(b, undefined, { sensitivity: 'base' }) ||
          a.localeCompare(b),
      );
    return { paths };
  } catch {
    return { paths: [] };
  }
});

// ── browser profiles ─────────────────────────────────────────────────

function listBrowserProfiles(): BrowserProfileRow[] {
  return db
    .prepare<[], BrowserProfileRow>(`SELECT * FROM browser_profiles ORDER BY name`)
    .all();
}

ipcMain.handle(IPC.BROWSER_PROFILES_LIST, () => {
  return { browser_profiles: listBrowserProfiles() };
});

ipcMain.handle(IPC.BROWSER_PROFILES_DISCOVER, () => {
  discoverBrowserProfiles();
  return { browser_profiles: listBrowserProfiles() };
});

// ── events ───────────────────────────────────────────────────────────

type UnifiedRow = {
  id: number;
  kind: EventKind;
  time: string;
  payload: string;
};

ipcMain.handle(
  IPC.EVENTS_QUERY,
  (
    _event,
    projectId: number,
    filters: {
      kinds?: EventKind[];
      changeTypes?: FileChangeType[];
      directoryIds?: number[];
      repoIds?: number[];
      browserProfileIds?: number[];
      filePath?: FilePathFilter;
      urlRules?: UrlRuleInput[];
      start?: string;
      end?: string;
      page?: number;
      pageSize?: number;
    },
  ) => {
    if (!getProject(projectId)) throw new Error('project not found');

    const q = filters ?? {};
    const hasKinds = !!(q.kinds && q.kinds.length > 0);
    const hasChangeTypeFilter = !!(q.changeTypes && q.changeTypes.length > 0);
    const hasDirFilter = !!(q.directoryIds && q.directoryIds.length > 0);
    const hasRepoFilter = !!(q.repoIds && q.repoIds.length > 0);
    const hasProfileFilter = !!(q.browserProfileIds && q.browserProfileIds.length > 0);
    const filePathPredicate = q.filePath ? makeFilePathPredicate(q.filePath) : null;
    const urlPredicate = makeUrlPredicate(q.urlRules);
    const kindAllowed = (k: EventKind) => !hasKinds || q.kinds!.includes(k);
    const wantFile =
      kindAllowed('file_change') &&
      !hasRepoFilter &&
      !hasProfileFilter &&
      !urlPredicate;
    const wantVisit =
      kindAllowed('website_visit') &&
      !hasDirFilter &&
      !hasRepoFilter &&
      !hasChangeTypeFilter &&
      !filePathPredicate;
    const wantCommit =
      kindAllowed('commit') &&
      !hasDirFilter &&
      !hasProfileFilter &&
      !hasChangeTypeFilter &&
      !filePathPredicate &&
      !urlPredicate;

    const page = Math.max(1, parseInt(String(q.page ?? '1'), 10) || 1);
    const pageSize = Math.min(
      500,
      Math.max(1, parseInt(String(q.pageSize ?? '50'), 10) || 50),
    );

    // File-path filtering uses a friendly-glob matcher that can't be expressed
    // purely in SQL. When it's active, restrict to file_change rows, pull the
    // full candidate set (narrowed by a safe LIKE prefilter when possible),
    // apply the predicate in JS, then paginate.
    if (filePathPredicate) {
      if (!wantFile) {
        return { total: 0, page, pageSize, rows: [] };
      }

      const where: string[] = ['pfc.project_id = ?'];
      const params: unknown[] = [projectId];
      if (q.start) {
        where.push('fc.time >= ?');
        params.push(q.start);
      }
      if (q.end) {
        where.push('fc.time <= ?');
        params.push(q.end);
      }
      if (hasDirFilter) {
        where.push(`fc.directory_id IN (${q.directoryIds!.map(() => '?').join(',')})`);
        params.push(...q.directoryIds!);
      }
      if (hasChangeTypeFilter) {
        where.push(`fc.change_type IN (${q.changeTypes!.map(() => '?').join(',')})`);
        params.push(...q.changeTypes!);
      }
      const prefilter = buildFilePathIncludePrefilter(q.filePath?.include, 'fc.filepath_norm');
      if (prefilter) {
        where.push(prefilter.clause);
        params.push(...prefilter.params);
      }

      const rows = db
        .prepare(
          `SELECT fc.id AS id, fc.time AS time, fc.change_type AS changeType,
                  fc.filename AS filename, fc.filepath AS filepath,
                  fc.filepath_norm AS filepathNorm, d.path AS directory,
                  fc.directory_id AS directoryId, fc.extra AS extra
             FROM project_file_changes pfc
             JOIN file_changes fc ON fc.id = pfc.file_change_id
             JOIN directories d   ON d.id = fc.directory_id
            WHERE ${where.join(' AND ')}
            ORDER BY fc.time DESC`,
        )
        .all(...params) as {
        id: number;
        time: string;
        changeType: FileChangeType;
        filename: string;
        filepath: string;
        filepathNorm: string;
        directory: string;
        directoryId: number;
        extra: string;
      }[];

      const filtered = rows.filter((r) => filePathPredicate(r.filepathNorm));
      const total = filtered.length;
      const offset = (page - 1) * pageSize;
      const pageRows = filtered.slice(offset, offset + pageSize).map((r) => ({
        id: r.id,
        kind: 'file_change' as const,
        time: r.time,
        changeType: r.changeType,
        filename: r.filename,
        filepath: r.filepath,
        directory: r.directory,
        directoryId: r.directoryId,
        extra: JSON.parse(r.extra),
      }));

      return { total, page, pageSize, rows: pageRows };
    }

    // URL filtering uses the same rule matcher as URL attribution rules, which
    // can't be expressed in SQL (regex/domain). When it's active, restrict to
    // website_visit rows, pull the candidate set, apply the predicate in JS,
    // then paginate.
    if (urlPredicate) {
      if (!wantVisit) {
        return { total: 0, page, pageSize, rows: [] };
      }

      const where: string[] = ['pwv.project_id = ?'];
      const params: unknown[] = [projectId];
      if (q.start) {
        where.push('wv.time >= ?');
        params.push(q.start);
      }
      if (q.end) {
        where.push('wv.time <= ?');
        params.push(q.end);
      }
      if (hasProfileFilter) {
        where.push(
          `wv.browser_profile_id IN (${q.browserProfileIds!.map(() => '?').join(',')})`,
        );
        params.push(...q.browserProfileIds!);
      }

      const rows = db
        .prepare(
          `SELECT wv.id AS id, wv.time AS time, wv.name AS name, wv.url AS url,
                  bp.name AS browserProfile, wv.browser_profile_id AS browserProfileId,
                  wv.extra AS extra
             FROM project_website_visits pwv
             JOIN website_visits wv   ON wv.id = pwv.website_visit_id
             JOIN browser_profiles bp ON bp.id = wv.browser_profile_id
            WHERE ${where.join(' AND ')}
            ORDER BY wv.time DESC`,
        )
        .all(...params) as {
        id: number;
        time: string;
        name: string | null;
        url: string;
        browserProfile: string;
        browserProfileId: number;
        extra: string;
      }[];

      const filtered = rows.filter((r) => urlPredicate(r.url));
      const total = filtered.length;
      const offset = (page - 1) * pageSize;
      const pageRows = filtered.slice(offset, offset + pageSize).map((r) => ({
        id: r.id,
        kind: 'website_visit' as const,
        time: r.time,
        name: r.name,
        url: r.url,
        browserProfile: r.browserProfile,
        browserProfileId: r.browserProfileId,
        extra: JSON.parse(r.extra),
      }));

      return { total, page, pageSize, rows: pageRows };
    }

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
      if (hasDirFilter) {
        where.push(`fc.directory_id IN (${q.directoryIds!.map(() => '?').join(',')})`);
        params.push(...q.directoryIds!);
      }
      if (hasChangeTypeFilter) {
        where.push(`fc.change_type IN (${q.changeTypes!.map(() => '?').join(',')})`);
        params.push(...q.changeTypes!);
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
      if (hasProfileFilter) {
        where.push(
          `wv.browser_profile_id IN (${q.browserProfileIds!.map(() => '?').join(',')})`,
        );
        params.push(...q.browserProfileIds!);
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
      if (hasRepoFilter) {
        where.push(`c.repo_id IN (${q.repoIds!.map(() => '?').join(',')})`);
        params.push(...q.repoIds!);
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
  IPC.EVENTS_DELETE_ATTRIBUTIONS,
  (_event, projectId: number, items: EventAttributionRef[]) => {
    const stmts = {
      file_change: db.prepare<[number, number]>(
        `DELETE FROM project_file_changes WHERE project_id = ? AND file_change_id = ?`,
      ),
      website_visit: db.prepare<[number, number]>(
        `DELETE FROM project_website_visits WHERE project_id = ? AND website_visit_id = ?`,
      ),
      commit: db.prepare<[number, number]>(
        `DELETE FROM project_commits WHERE project_id = ? AND commit_id = ?`,
      ),
    } satisfies Record<EventKind, unknown>;
    const tx = db.transaction((xs: EventAttributionRef[]) => {
      let deleted = 0;
      for (const x of xs) {
        const stmt = stmts[x.kind];
        if (!stmt) throw new Error('invalid kind');
        deleted += stmt.run(projectId, x.id).changes;
      }
      return deleted;
    });
    return { deleted: tx(items) };
  },
);
