import { eq } from 'drizzle-orm';

import { db, sqlite } from '../db';
import { projects } from '../db/schema';
import type {
  ActivityPeriod,
  EventKind,
  ResolveActivityPeriodsResponse,
} from '../../shared/ipc';

type TimedEvent = {
  time: string;
  kind: EventKind;
};

const selectEventsSql = `
  SELECT time, kind FROM (
    SELECT fc.time AS time, 'file_change' AS kind
      FROM project_file_changes pfc
      JOIN file_changes fc ON fc.id = pfc.file_change_id
     WHERE pfc.project_id = ? AND fc.time >= ? AND fc.time <= ?
    UNION ALL
    SELECT wv.time AS time, 'website_visit' AS kind
      FROM project_website_visits pwv
      JOIN website_visits wv ON wv.id = pwv.website_visit_id
     WHERE pwv.project_id = ? AND wv.time >= ? AND wv.time <= ?
    UNION ALL
    SELECT c.time AS time, 'commit' AS kind
      FROM project_commits pc
      JOIN commits c ON c.id = pc.commit_id
     WHERE pc.project_id = ? AND c.time >= ? AND c.time <= ?
  )
  ORDER BY time ASC
`;

export function resolveActivityPeriods(
  projectId: number,
  windowStart: string,
  windowEnd: string,
): ResolveActivityPeriodsResponse {
  const params = db
    .select({
      idleTimeoutSeconds: projects.idleTimeoutSeconds,
      trailingDurationSeconds: projects.trailingDurationSeconds,
    })
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!params) throw new Error('project not found');

  const windowStartMs = Date.parse(windowStart);
  const windowEndMs = Date.parse(windowEnd);
  if (!Number.isFinite(windowStartMs) || !Number.isFinite(windowEndMs)) {
    throw new Error('invalid window range');
  }
  if (windowEndMs < windowStartMs) {
    return { periods: [] };
  }

  const idleMs = params.idleTimeoutSeconds * 1000;
  const trailingMs = params.trailingDurationSeconds * 1000;
  const fetchStart = new Date(windowStartMs - idleMs).toISOString();

  const events = sqlite
    .prepare<[number, string, string, number, string, string, number, string, string], TimedEvent>(
      selectEventsSql,
    )
    .all(
      projectId, fetchStart, windowEnd,
      projectId, fetchStart, windowEnd,
      projectId, fetchStart, windowEnd,
    );

  if (events.length === 0) return { periods: [] };

  const periods: ActivityPeriod[] = [];

  let groupStartMs = Date.parse(events[0].time);
  let groupEndMs = groupStartMs;
  let groupCounts = { file_change: 0, website_visit: 0, commit: 0 };
  groupCounts[events[0].kind]++;

  const flushGroup = () => {
    const rawEndMs = groupEndMs + trailingMs;
    if (rawEndMs < windowStartMs || groupStartMs > windowEndMs) return;

    const truncatedLeft = groupStartMs < windowStartMs;
    const truncatedRight = rawEndMs > windowEndMs;
    const start = truncatedLeft ? windowStart : new Date(groupStartMs).toISOString();
    const end = truncatedRight ? windowEnd : new Date(rawEndMs).toISOString();
    const clippedStartMs = Math.max(groupStartMs, windowStartMs);
    const clippedEndMs = Math.min(rawEndMs, windowEndMs);

    periods.push({
      start,
      end,
      durationSeconds: Math.max(0, (clippedEndMs - clippedStartMs) / 1000),
      counts: { ...groupCounts },
      truncatedLeft,
      truncatedRight,
    });
  };

  for (let i = 1; i < events.length; i++) {
    const event = events[i];
    const eventMs = Date.parse(event.time);
    if (eventMs - groupEndMs > idleMs) {
      flushGroup();
      groupStartMs = eventMs;
      groupEndMs = eventMs;
      groupCounts = { file_change: 0, website_visit: 0, commit: 0 };
    } else {
      groupEndMs = eventMs;
    }
    groupCounts[event.kind]++;
  }
  flushGroup();

  return { periods };
}
