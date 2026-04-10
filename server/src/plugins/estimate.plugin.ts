import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db.js';

type Query = {
  inactivityThreshold?: string; // minutes
  start?: string;
  end?: string;
};

type Kind = 'file_change' | 'website_visit' | 'commit';

type UnifiedRow = {
  id: number;
  kind: Kind;
  time: string;
  payload: string;
};

type EventOut = { id: number; kind: Kind; time: string } & Record<string, unknown>;

type Period = {
  start: string;
  end: string;
  durationMs: number;
  events: EventOut[];
};

function fetchAllEvents(start?: string, end?: string): UnifiedRow[] {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (start) {
    conditions.push('time >= ?');
    params.push(start);
  }
  if (end) {
    conditions.push('time <= ?');
    params.push(end);
  }
  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
  const sql = `
    SELECT id, 'file_change' AS kind, time,
           json_object('changeType', change_type, 'filename', filename,
                       'filepath', filepath, 'directory', directory) AS payload
    FROM file_changes ${where}
    UNION ALL
    SELECT id, 'website_visit' AS kind, time,
           json_object('name', name, 'url', url, 'browserProfileId', browser_profile_id) AS payload
    FROM website_visits ${where}
    UNION ALL
    SELECT id, 'commit' AS kind, time,
           json_object('hash', hash, 'message', message, 'repo', repo) AS payload
    FROM commits ${where}
    ORDER BY time ASC
  `;
  // params are reused 3x because the same WHERE appears three times
  const allParams = [...params, ...params, ...params];
  return db.prepare(sql).all(...allParams) as UnifiedRow[];
}

export const estimatePlugin: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: Query }>('/api/estimate', async (req, reply) => {
    const thresholdMinutes = Number(req.query.inactivityThreshold ?? '5');
    if (!Number.isFinite(thresholdMinutes) || thresholdMinutes <= 0) {
      return reply.code(400).send({ error: 'inactivityThreshold must be a positive number (minutes)' });
    }
    const thresholdMs = thresholdMinutes * 60 * 1000;

    const rows = fetchAllEvents(req.query.start, req.query.end);

    const periods: Period[] = [];
    let current: { startTime: number; endTime: number; events: EventOut[] } | null = null;

    for (const row of rows) {
      const t = new Date(row.time).getTime();
      const event: EventOut = {
        id: row.id,
        kind: row.kind,
        time: row.time,
        ...JSON.parse(row.payload),
      };
      if (current === null) {
        current = { startTime: t, endTime: t, events: [event] };
        continue;
      }
      if (t - current.endTime > thresholdMs) {
        periods.push({
          start: new Date(current.startTime).toISOString(),
          end: new Date(current.endTime).toISOString(),
          durationMs: current.endTime - current.startTime,
          events: current.events,
        });
        current = { startTime: t, endTime: t, events: [event] };
      } else {
        current.endTime = t;
        current.events.push(event);
      }
    }
    if (current !== null) {
      periods.push({
        start: new Date(current.startTime).toISOString(),
        end: new Date(current.endTime).toISOString(),
        durationMs: current.endTime - current.startTime,
        events: current.events,
      });
    }

    const totalActiveMs = periods.reduce((sum, p) => sum + p.durationMs, 0);
    return {
      thresholdMinutes,
      totalActiveMs,
      totalActiveMinutes: Math.round(totalActiveMs / 60000),
      periodCount: periods.length,
      periods,
    };
  });
};
