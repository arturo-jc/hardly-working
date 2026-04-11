import type { FastifyPluginAsync } from 'fastify';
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
} from '../db.js';
import { restartWatcher } from '../services/watcher.service.js';

const URL_MATCH_TYPES = ['exact', 'prefix', 'contains', 'regex', 'domain'] as const;
type UrlMatchType = (typeof URL_MATCH_TYPES)[number];

type LogKind = 'file_change' | 'website_visit' | 'commit';

function isValidDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isValidRepo(path: string): boolean {
  if (!isValidDirectory(path)) return false;
  // Either a working tree (.git directory) or a bare repo. Use the simple check.
  return existsSync(join(path, '.git'));
}

function isValidBrowserProfile(path: string): boolean {
  if (!isValidDirectory(path)) return false;
  // Chrome stores its history sqlite at <profile>/History.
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

export const projectsPlugin: FastifyPluginAsync = async (app) => {
  // ──────────────────────────────────────────────────────────── projects ──
  app.get('/api/projects', async () => {
    const projects = db
      .prepare<[], ProjectRow>(`SELECT * FROM projects ORDER BY last_updated_at DESC`)
      .all();
    return { projects };
  });

  app.post<{ Body: { name?: string } }>('/api/projects', async (req, reply) => {
    const name = req.body?.name?.trim();
    if (!name) return reply.code(400).send({ error: 'name is required' });
    const result = db.prepare(`INSERT INTO projects (name) VALUES (?)`).run(name);
    const project = getProject(Number(result.lastInsertRowid))!;
    return { project };
  });

  app.get<{ Params: { projectId: string } }>('/api/projects/:projectId', async (req, reply) => {
    const projectId = Number(req.params.projectId);
    const details = getProjectDetails(projectId);
    if (!details) return reply.code(404).send({ error: 'project not found' });
    return details;
  });

  app.delete<{ Params: { projectId: string } }>(
    '/api/projects/:projectId',
    async (req, reply) => {
      const projectId = Number(req.params.projectId);
      const result = db.prepare(`DELETE FROM projects WHERE id = ?`).run(projectId);
      if (result.changes === 0) return reply.code(404).send({ error: 'project not found' });
      // Project deletion may free up directories that no other project uses.
      // Restart the watcher so it stops watching them.
      await restartWatcher();
      return { deleted: result.changes };
    },
  );

  // ─────────────────────────────────────────────── project directories ──
  app.post<{ Params: { projectId: string }; Body: { path?: string } }>(
    '/api/projects/:projectId/directories',
    async (req, reply) => {
      const projectId = Number(req.params.projectId);
      const path = req.body?.path?.trim();
      if (!path) return reply.code(400).send({ error: 'path is required' });
      if (!getProject(projectId)) return reply.code(404).send({ error: 'project not found' });
      if (!isValidDirectory(path)) {
        return reply.code(400).send({ error: 'path is not a directory or does not exist' });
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
      })(path);

      bumpProjectUpdated(projectId);
      await restartWatcher();
      return { directory };
    },
  );

  app.delete<{ Params: { projectId: string; directoryId: string } }>(
    '/api/projects/:projectId/directories/:directoryId',
    async (req, reply) => {
      const projectId = Number(req.params.projectId);
      const directoryId = Number(req.params.directoryId);

      const result = db.transaction(() => {
        const del = db
          .prepare(
            `DELETE FROM project_directories WHERE project_id = ? AND directory_id = ?`,
          )
          .run(projectId, directoryId);
        if (del.changes === 0) return { changes: 0 };
        // Garbage collect orphaned directory rows.
        const stillReferenced = db
          .prepare<[number], { c: number }>(
            `SELECT COUNT(*) AS c FROM project_directories WHERE directory_id = ?`,
          )
          .get(directoryId)!;
        if (stillReferenced.c === 0) {
          db.prepare(`DELETE FROM directories WHERE id = ?`).run(directoryId);
        }
        return { changes: del.changes };
      })();

      if (result.changes === 0) {
        return reply.code(404).send({ error: 'project_directory not found' });
      }
      bumpProjectUpdated(projectId);
      await restartWatcher();
      return { deleted: result.changes };
    },
  );

  // ──────────────────────────────────────────────────── project repos ──
  app.post<{ Params: { projectId: string }; Body: { path?: string } }>(
    '/api/projects/:projectId/repos',
    async (req, reply) => {
      const projectId = Number(req.params.projectId);
      const path = req.body?.path?.trim();
      if (!path) return reply.code(400).send({ error: 'path is required' });
      if (!getProject(projectId)) return reply.code(404).send({ error: 'project not found' });
      if (!isValidRepo(path)) {
        return reply
          .code(400)
          .send({ error: 'path is not a git repository (no .git directory found)' });
      }

      const repo = db.transaction((p: string): RepoRow => {
        db.prepare(`INSERT OR IGNORE INTO repos (path) VALUES (?)`).run(p);
        const r = db.prepare<[string], RepoRow>(`SELECT * FROM repos WHERE path = ?`).get(p)!;
        db.prepare(
          `INSERT OR IGNORE INTO project_repos (project_id, repo_id) VALUES (?, ?)`,
        ).run(projectId, r.id);
        return r;
      })(path);

      bumpProjectUpdated(projectId);
      return { repo };
    },
  );

  app.delete<{ Params: { projectId: string; repoId: string } }>(
    '/api/projects/:projectId/repos/:repoId',
    async (req, reply) => {
      const projectId = Number(req.params.projectId);
      const repoId = Number(req.params.repoId);

      const result = db.transaction(() => {
        const del = db
          .prepare(`DELETE FROM project_repos WHERE project_id = ? AND repo_id = ?`)
          .run(projectId, repoId);
        if (del.changes === 0) return { changes: 0 };
        const stillReferenced = db
          .prepare<[number], { c: number }>(
            `SELECT COUNT(*) AS c FROM project_repos WHERE repo_id = ?`,
          )
          .get(repoId)!;
        if (stillReferenced.c === 0) {
          db.prepare(`DELETE FROM repos WHERE id = ?`).run(repoId);
        }
        return { changes: del.changes };
      })();

      if (result.changes === 0) {
        return reply.code(404).send({ error: 'project_repo not found' });
      }
      bumpProjectUpdated(projectId);
      return { deleted: result.changes };
    },
  );

  // ───────────────────────────────────────── project browser profiles ──
  app.post<{
    Params: { projectId: string };
    Body: { name?: string; path?: string };
  }>('/api/projects/:projectId/browser-profiles', async (req, reply) => {
    const projectId = Number(req.params.projectId);
    const name = req.body?.name?.trim();
    const path = req.body?.path?.trim();
    if (!name) return reply.code(400).send({ error: 'name is required' });
    if (!path) return reply.code(400).send({ error: 'path is required' });
    if (!getProject(projectId)) return reply.code(404).send({ error: 'project not found' });
    if (!isValidBrowserProfile(path)) {
      return reply
        .code(400)
        .send({ error: 'path is not a Chrome profile directory (no History file found)' });
    }

    const result = db.transaction(() => {
      db.prepare(`INSERT OR IGNORE INTO browser_profiles (name, path) VALUES (?, ?)`).run(
        name,
        path,
      );
      const bp = db
        .prepare<[string], BrowserProfileRow>(`SELECT * FROM browser_profiles WHERE path = ?`)
        .get(path)!;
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
    return {
      id: result.project_browser_profile.id,
      browser_profile: result.browser_profile,
      url_rules: [] as UrlRuleRow[],
    };
  });

  app.delete<{ Params: { projectId: string; projectBrowserProfileId: string } }>(
    '/api/projects/:projectId/browser-profiles/:projectBrowserProfileId',
    async (req, reply) => {
      const projectId = Number(req.params.projectId);
      const pbpId = Number(req.params.projectBrowserProfileId);

      const result = db.transaction(() => {
        const pbp = db
          .prepare<[number, number], ProjectBrowserProfileRow>(
            `SELECT * FROM project_browser_profiles WHERE id = ? AND project_id = ?`,
          )
          .get(pbpId, projectId);
        if (!pbp) return { changes: 0 };
        const del = db
          .prepare(`DELETE FROM project_browser_profiles WHERE id = ?`)
          .run(pbpId);
        const stillReferenced = db
          .prepare<[number], { c: number }>(
            `SELECT COUNT(*) AS c FROM project_browser_profiles WHERE browser_profile_id = ?`,
          )
          .get(pbp.browser_profile_id)!;
        if (stillReferenced.c === 0) {
          db.prepare(`DELETE FROM browser_profiles WHERE id = ?`).run(pbp.browser_profile_id);
        }
        return { changes: del.changes };
      })();

      if (result.changes === 0) {
        return reply.code(404).send({ error: 'project_browser_profile not found' });
      }
      bumpProjectUpdated(projectId);
      return { deleted: result.changes };
    },
  );

  // ───────────────────────────────────────────────────────── url rules ──
  app.post<{
    Params: { projectId: string; projectBrowserProfileId: string };
    Body: { pattern?: string; match_type?: string };
  }>(
    '/api/projects/:projectId/browser-profiles/:projectBrowserProfileId/url-rules',
    async (req, reply) => {
      const projectId = Number(req.params.projectId);
      const pbpId = Number(req.params.projectBrowserProfileId);
      const pattern = req.body?.pattern?.trim();
      const matchType = req.body?.match_type as UrlMatchType | undefined;
      if (!pattern) return reply.code(400).send({ error: 'pattern is required' });
      if (!matchType || !URL_MATCH_TYPES.includes(matchType)) {
        return reply
          .code(400)
          .send({ error: `match_type must be one of: ${URL_MATCH_TYPES.join(', ')}` });
      }

      const owns = db
        .prepare<[number, number], { c: number }>(
          `SELECT COUNT(*) AS c FROM project_browser_profiles WHERE id = ? AND project_id = ?`,
        )
        .get(pbpId, projectId)!;
      if (owns.c === 0) {
        return reply.code(404).send({ error: 'project_browser_profile not found' });
      }

      const result = db
        .prepare(
          `INSERT INTO url_rules (project_browser_profile_id, pattern, match_type) VALUES (?, ?, ?)`,
        )
        .run(pbpId, pattern, matchType);
      const rule = db
        .prepare<[number], UrlRuleRow>(`SELECT * FROM url_rules WHERE id = ?`)
        .get(Number(result.lastInsertRowid))!;
      bumpProjectUpdated(projectId);
      return { url_rule: rule };
    },
  );

  app.delete<{ Params: { projectId: string; urlRuleId: string } }>(
    '/api/projects/:projectId/url-rules/:urlRuleId',
    async (req, reply) => {
      const projectId = Number(req.params.projectId);
      const urlRuleId = Number(req.params.urlRuleId);

      // Verify the rule belongs to a profile owned by this project.
      const owns = db
        .prepare<[number, number], { c: number }>(
          `SELECT COUNT(*) AS c
             FROM url_rules ur
             JOIN project_browser_profiles pbp ON pbp.id = ur.project_browser_profile_id
            WHERE ur.id = ? AND pbp.project_id = ?`,
        )
        .get(urlRuleId, projectId)!;
      if (owns.c === 0) return reply.code(404).send({ error: 'url_rule not found' });

      const del = db.prepare(`DELETE FROM url_rules WHERE id = ?`).run(urlRuleId);
      bumpProjectUpdated(projectId);
      return { deleted: del.changes };
    },
  );

  // ──────────────────────────────────────────────────────── project logs ──
  type LogQuery = {
    kind?: LogKind;
    start?: string;
    end?: string;
    page?: string;
    pageSize?: string;
  };

  type UnifiedRow = {
    id: number;
    kind: LogKind;
    time: string;
    payload: string;
  };

  app.get<{ Params: { projectId: string }; Querystring: LogQuery }>(
    '/api/projects/:projectId/logs',
    async (req, reply) => {
      const projectId = Number(req.params.projectId);
      if (!getProject(projectId)) return reply.code(404).send({ error: 'project not found' });

      const q = req.query;
      const wantFile = !q.kind || q.kind === 'file_change';
      const wantVisit = !q.kind || q.kind === 'website_visit';
      const wantCommit = !q.kind || q.kind === 'commit';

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

      const page = Math.max(1, parseInt(q.page ?? '1', 10) || 1);
      const pageSize = Math.min(500, Math.max(1, parseInt(q.pageSize ?? '50', 10) || 50));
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

  app.delete<{
    Params: { projectId: string; id: string };
    Querystring: { kind?: LogKind };
  }>('/api/projects/:projectId/logs/:id', async (req, reply) => {
    const projectId = Number(req.params.projectId);
    const id = Number(req.params.id);
    const kind = req.query.kind;
    if (!kind) return reply.code(400).send({ error: 'kind query param is required' });

    // Delete the attribution row only — events are canonical and stay put.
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
      return reply.code(400).send({ error: 'invalid kind' });
    }

    const del = db
      .prepare(`DELETE FROM ${table} WHERE project_id = ? AND ${column} = ?`)
      .run(projectId, id);
    return { deleted: del.changes };
  });
};
