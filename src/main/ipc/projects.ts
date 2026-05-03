import { ipcMain } from 'electron';
import { readdir } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { and, desc, eq, inArray } from 'drizzle-orm';

import { db, sqlite } from '../db';
import {
  browserProfiles,
  directories,
  projectBrowserProfiles,
  projectCommits,
  projectDirectories,
  projectFileChanges,
  projectRepos,
  projectWebsiteVisits,
  projects,
  repos,
  urlRules,
} from '../db/schema';
import {
  IPC,
  type EventAttributionRef,
  type EventKind,
  type FilePathFilter,
  type FileChangeType,
  type Project,
  type ProjectBrowserProfile,
  type ProjectDetails,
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

function projectExists(projectId: number): boolean {
  const row = db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  return row !== undefined;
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

function getProjectDetails(projectId: number): ProjectDetails | null {
  const project = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!project) return null;

  const dirs = db
    .select({
      id: directories.id,
      path: directories.path,
      createdAt: directories.createdAt,
    })
    .from(directories)
    .innerJoin(
      projectDirectories,
      eq(projectDirectories.directoryId, directories.id),
    )
    .where(eq(projectDirectories.projectId, projectId))
    .orderBy(directories.path)
    .all();

  const repoRows = db
    .select({
      id: repos.id,
      path: repos.path,
      createdAt: repos.createdAt,
      syncCursor: repos.syncCursor,
      lastSyncedAt: repos.lastSyncedAt,
    })
    .from(repos)
    .innerJoin(projectRepos, eq(projectRepos.repoId, repos.id))
    .where(eq(projectRepos.projectId, projectId))
    .orderBy(repos.path)
    .all();

  const profilesRaw = db
    .select({
      pbpId: projectBrowserProfiles.id,
      browserProfile: {
        id: browserProfiles.id,
        name: browserProfiles.name,
        path: browserProfiles.path,
        createdAt: browserProfiles.createdAt,
        syncCursor: browserProfiles.syncCursor,
        lastSyncedAt: browserProfiles.lastSyncedAt,
      },
    })
    .from(projectBrowserProfiles)
    .innerJoin(
      browserProfiles,
      eq(browserProfiles.id, projectBrowserProfiles.browserProfileId),
    )
    .where(eq(projectBrowserProfiles.projectId, projectId))
    .orderBy(browserProfiles.name)
    .all();

  const rulesByPbp = new Map<number, ProjectBrowserProfile['urlRules']>();
  if (profilesRaw.length > 0) {
    const pbpIds = profilesRaw.map((p) => p.pbpId);
    const rules = db
      .select()
      .from(urlRules)
      .where(inArray(urlRules.projectBrowserProfileId, pbpIds))
      .orderBy(urlRules.createdAt)
      .all();
    for (const r of rules) {
      const list = rulesByPbp.get(r.projectBrowserProfileId) ?? [];
      list.push(r);
      rulesByPbp.set(r.projectBrowserProfileId, list);
    }
  }

  const browserProfilesOut: ProjectBrowserProfile[] = profilesRaw.map((p) => ({
    id: p.pbpId,
    browserProfile: p.browserProfile,
    urlRules: rulesByPbp.get(p.pbpId) ?? [],
  }));

  return {
    id: project.id,
    name: project.name,
    createdAt: project.createdAt,
    lastUpdatedAt: project.lastUpdatedAt,
    idleTimeoutSeconds: project.idleTimeoutSeconds,
    trailingDurationSeconds: project.trailingDurationSeconds,
    hourlyRateCents: project.hourlyRateCents,
    currencyCode: project.currencyCode,
    directories: dirs,
    repos: repoRows,
    browserProfiles: browserProfilesOut,
  };
}

// ── projects ──────────────────────────────────────────────────────────

ipcMain.handle(IPC.PROJECTS_LIST, () => {
  const rows = db
    .select({
      id: projects.id,
      name: projects.name,
      lastUpdatedAt: projects.lastUpdatedAt,
    })
    .from(projects)
    .orderBy(desc(projects.lastUpdatedAt))
    .all();
  return { projects: rows satisfies Project[] };
});

ipcMain.handle(IPC.PROJECTS_CREATE, (_event, name: string) => {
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
  const result = db
    .delete(projects)
    .where(eq(projects.id, projectId))
    .run();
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

function listBrowserProfiles() {
  return db
    .select()
    .from(browserProfiles)
    .orderBy(browserProfiles.name)
    .all();
}

ipcMain.handle(IPC.BROWSER_PROFILES_LIST, () => {
  return { browserProfiles: listBrowserProfiles() };
});

ipcMain.handle(IPC.BROWSER_PROFILES_DISCOVER, () => {
  discoverBrowserProfiles();
  return { browserProfiles: listBrowserProfiles() };
});

// ── events ───────────────────────────────────────────────────────────
//
// EVENTS_QUERY is left as raw SQL against the `sqlite` handle. The unified
// shape (UNION ALL across three tables, json_object payload, dynamic WHERE
// composition, JS-side prefilters) doesn't get clearer through a query
// builder, so it stays close to what SQLite executes.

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
    if (!projectExists(projectId)) throw new Error('project not found');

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

      const rows = sqlite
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

      const rows = sqlite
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

    const querySql =
      parts.length === 0
        ? `SELECT NULL AS id, NULL AS kind, NULL AS time, NULL AS payload WHERE 0`
        : parts.join(' UNION ALL ');

    const offset = (page - 1) * pageSize;

    const countSql = `SELECT COUNT(*) AS c FROM (${querySql})`;
    const total = (sqlite.prepare(countSql).get(...params) as { c: number }).c;

    const dataSql = `${querySql} ORDER BY time DESC LIMIT ? OFFSET ?`;
    const rows = sqlite.prepare(dataSql).all(...params, pageSize, offset) as UnifiedRow[];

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
    const deleted = db.transaction((tx) => {
      let count = 0;
      for (const x of items) {
        if (x.kind === 'file_change') {
          count += tx
            .delete(projectFileChanges)
            .where(
              and(
                eq(projectFileChanges.projectId, projectId),
                eq(projectFileChanges.fileChangeId, x.id),
              ),
            )
            .run().changes;
        } else if (x.kind === 'website_visit') {
          count += tx
            .delete(projectWebsiteVisits)
            .where(
              and(
                eq(projectWebsiteVisits.projectId, projectId),
                eq(projectWebsiteVisits.websiteVisitId, x.id),
              ),
            )
            .run().changes;
        } else if (x.kind === 'commit') {
          count += tx
            .delete(projectCommits)
            .where(
              and(
                eq(projectCommits.projectId, projectId),
                eq(projectCommits.commitId, x.id),
              ),
            )
            .run().changes;
        } else {
          throw new Error('invalid kind');
        }
      }
      return count;
    });
    return { deleted };
  },
);

