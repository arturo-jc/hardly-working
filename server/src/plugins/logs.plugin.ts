import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db.js';

type Kind = 'file_change' | 'website_visit' | 'commit';

type LogQuery = {
  kind?: Kind;
  start?: string;
  end?: string;
  directory?: string;
  url?: string;
  repo?: string;
  browserProfileId?: string;
  page?: string;
  pageSize?: string;
};

type UnifiedRow = {
  id: number;
  kind: Kind;
  time: string;
  payload: string;
};

function buildUnion(filters: LogQuery): { sql: string; params: unknown[] } {
  const parts: string[] = [];
  const params: unknown[] = [];

  const wantFile = !filters.kind || filters.kind === 'file_change';
  const wantVisit = !filters.kind || filters.kind === 'website_visit';
  const wantCommit = !filters.kind || filters.kind === 'commit';

  // file_changes excluded if url/repo/browserProfileId filters are set
  const fileExcluded = !!(filters.url || filters.repo || filters.browserProfileId);
  if (wantFile && !fileExcluded) {
    const where: string[] = [];
    if (filters.start) {
      where.push('time >= ?');
      params.push(filters.start);
    }
    if (filters.end) {
      where.push('time <= ?');
      params.push(filters.end);
    }
    if (filters.directory) {
      where.push('directory = ?');
      params.push(filters.directory);
    }
    parts.push(
      `SELECT id, 'file_change' AS kind, time,
              json_object('changeType', change_type, 'filename', filename,
                          'filepath', filepath, 'directory', directory, 'extra', json(extra)) AS payload
       FROM file_changes${where.length ? ' WHERE ' + where.join(' AND ') : ''}`,
    );
  }

  const visitExcluded = !!(filters.directory || filters.repo);
  if (wantVisit && !visitExcluded) {
    const where: string[] = [];
    if (filters.start) {
      where.push('time >= ?');
      params.push(filters.start);
    }
    if (filters.end) {
      where.push('time <= ?');
      params.push(filters.end);
    }
    if (filters.url) {
      where.push('url LIKE ?');
      params.push(`%${filters.url}%`);
    }
    if (filters.browserProfileId) {
      where.push('browser_profile_id = ?');
      params.push(filters.browserProfileId);
    }
    parts.push(
      `SELECT id, 'website_visit' AS kind, time,
              json_object('name', name, 'url', url, 'browserProfileId', browser_profile_id,
                          'extra', json(extra)) AS payload
       FROM website_visits${where.length ? ' WHERE ' + where.join(' AND ') : ''}`,
    );
  }

  const commitExcluded = !!(filters.directory || filters.url || filters.browserProfileId);
  if (wantCommit && !commitExcluded) {
    const where: string[] = [];
    if (filters.start) {
      where.push('time >= ?');
      params.push(filters.start);
    }
    if (filters.end) {
      where.push('time <= ?');
      params.push(filters.end);
    }
    if (filters.repo) {
      where.push('repo = ?');
      params.push(filters.repo);
    }
    parts.push(
      `SELECT id, 'commit' AS kind, time,
              json_object('hash', hash, 'message', message, 'description', description,
                          'repo', repo, 'extra', json(extra)) AS payload
       FROM commits${where.length ? ' WHERE ' + where.join(' AND ') : ''}`,
    );
  }

  if (parts.length === 0) {
    return { sql: 'SELECT NULL AS id, NULL AS kind, NULL AS time, NULL AS payload WHERE 0', params: [] };
  }

  return { sql: parts.join(' UNION ALL '), params };
}

export const logsPlugin: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: LogQuery }>('/api/logs', async (req) => {
    const q = req.query;
    const { sql, params } = buildUnion(q);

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
  });

  app.delete<{ Params: { id: string }; Querystring: { kind?: Kind } }>(
    '/api/logs/:id',
    async (req, reply) => {
      const id = parseInt(req.params.id, 10);
      const kind = req.query.kind;
      if (!kind) return reply.code(400).send({ error: 'kind query param is required' });
      const table =
        kind === 'file_change'
          ? 'file_changes'
          : kind === 'website_visit'
            ? 'website_visits'
            : kind === 'commit'
              ? 'commits'
              : null;
      if (!table) return reply.code(400).send({ error: 'invalid kind' });
      const result = db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
      return { deleted: result.changes };
    },
  );
};
