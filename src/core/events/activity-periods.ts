import { eq } from "drizzle-orm";

import { db, sqlite } from "../db/client";
import { projects } from "../db/schema";
import {
  buildEventsRangeQuery,
  flattenEventRow,
} from "../db/queries/events.mjs";
import type {
  ActivityPeriod,
  LatestActivityPeriodResponse,
  ResolveActivityPeriodsOptions,
  ResolveActivityPeriodsResponse,
} from "../../shared/types/activity-period";
import type { EventKind, EventRow } from "../../shared/types/event";

type LightEvent = { time: string; kind: EventKind; n: number };

const LATEST_EVENT_TIME_SQL = `
SELECT MAX(time) AS time FROM (
  SELECT fc.time
    FROM file_changes fc
    CROSS JOIN project_file_changes pfc
      ON pfc.file_change_id = fc.id AND pfc.project_id = :projectId
  UNION ALL
  SELECT wv.time
    FROM website_visits wv
    CROSS JOIN project_website_visits pwv
      ON pwv.website_visit_id = wv.id AND pwv.project_id = :projectId
  UNION ALL
  SELECT c.time
    FROM commits c
    CROSS JOIN project_commits pc
      ON pc.commit_id = c.id AND pc.project_id = :projectId
)
`;

// Full rows count 1 apiece; coalesced light rows carry their bucket size.
function eventCount(event: LightEvent | EventRow): number {
  return "n" in event ? event.n : 1;
}

export function resolveActivityPeriods(
  projectId: number,
  windowStart: string,
  windowEnd: string,
  options: ResolveActivityPeriodsOptions = {},
): ResolveActivityPeriodsResponse {
  const params = db
    .select({
      idleTimeoutSeconds: projects.idleTimeoutSeconds,
      trailingDurationSeconds: projects.trailingDurationSeconds,
    })
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!params) throw new Error("project not found");

  const windowStartMs = Date.parse(windowStart);
  const windowEndMs = Date.parse(windowEnd);
  if (!Number.isFinite(windowStartMs) || !Number.isFinite(windowEndMs)) {
    throw new Error("invalid window range");
  }
  if (windowEndMs < windowStartMs) {
    return { periods: [] };
  }

  const idleMs = params.idleTimeoutSeconds * 1000;
  const trailingMs = params.trailingDurationSeconds * 1000;
  // Fetch idle past both window edges: an event up to idle before the start
  // can begin a period that spills in, and an event up to idle after the end
  // decides whether the last period runs through the boundary (rather than
  // stopping at last-event + trailing inside it). Both spills are clipped by
  // flushGroup; without the right-side margin, durations summed over a tiling
  // of windows lose up to (idle - trailing) per boundary vs. the true total.
  const fetchStart = new Date(windowStartMs - idleMs).toISOString();
  const fetchEnd = new Date(windowEndMs + idleMs).toISOString();

  const includeEvents = options.includeEvents === true;

  const events: (LightEvent | EventRow)[] = includeEvents
    ? fetchFullEvents(projectId, fetchStart, fetchEnd)
    : fetchLightEvents(projectId, fetchStart, fetchEnd);

  if (events.length === 0) return { periods: [] };

  const periods: ActivityPeriod[] = [];

  let groupStartMs = Date.parse(events[0].time);
  let groupEndMs = groupStartMs;
  let groupCounts = { file_change: 0, website_visit: 0, commit: 0 };
  let groupEvents: EventRow[] = [];
  groupCounts[events[0].kind] += eventCount(events[0]);
  if (includeEvents) groupEvents.push(events[0] as EventRow);

  const flushGroup = () => {
    const rawEndMs = groupEndMs + trailingMs;
    if (rawEndMs < windowStartMs || groupStartMs > windowEndMs) return;

    const truncatedLeft = groupStartMs < windowStartMs;
    const truncatedRight = rawEndMs > windowEndMs;
    const start = truncatedLeft
      ? windowStart
      : new Date(groupStartMs).toISOString();
    const end = truncatedRight ? windowEnd : new Date(rawEndMs).toISOString();
    const clippedStartMs = Math.max(groupStartMs, windowStartMs);
    const clippedEndMs = Math.min(rawEndMs, windowEndMs);

    const period: ActivityPeriod = {
      start,
      end,
      durationSeconds: Math.max(0, (clippedEndMs - clippedStartMs) / 1000),
      counts: { ...groupCounts },
      truncatedLeft,
      truncatedRight,
    };
    if (includeEvents) period.events = groupEvents;
    periods.push(period);
  };

  for (let i = 1; i < events.length; i++) {
    const event = events[i];
    const eventMs = Date.parse(event.time);
    if (eventMs - groupEndMs > idleMs) {
      flushGroup();
      groupStartMs = eventMs;
      groupEndMs = eventMs;
      groupCounts = { file_change: 0, website_visit: 0, commit: 0 };
      groupEvents = [];
    } else {
      groupEndMs = eventMs;
    }
    groupCounts[event.kind] += eventCount(event);
    if (includeEvents) groupEvents.push(event as EventRow);
  }
  flushGroup();

  return { periods };
}

export function resolveLatestActivityPeriod(
  projectId: number,
): LatestActivityPeriodResponse {
  const params = db
    .select({
      idleTimeoutSeconds: projects.idleTimeoutSeconds,
      trailingDurationSeconds: projects.trailingDurationSeconds,
    })
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!params) throw new Error("project not found");

  const latest = sqlite.prepare(LATEST_EVENT_TIME_SQL).get({ projectId }) as {
    time: string | null;
  };
  if (!latest.time) return { period: null };

  const latestMs = Date.parse(latest.time);
  const end = new Date(
    latestMs + params.trailingDurationSeconds * 1000,
  ).toISOString();
  let lookbackMs = params.idleTimeoutSeconds * 1000;

  // A period can be longer than one idle timeout when events form an
  // uninterrupted chain. Expand backward until the resolver sees its true
  // beginning; the common case needs only one bounded range query.
  while (true) {
    const startMs = Math.max(0, latestMs - lookbackMs);
    const { periods } = resolveActivityPeriods(
      projectId,
      new Date(startMs).toISOString(),
      end,
      { includeEvents: true },
    );
    const period = periods.at(-1) ?? null;
    if (!period || !period.truncatedLeft || startMs === 0) return { period };
    lookbackMs *= 2;
  }
}

// Minute-coalesced light events. Events inside one minute can never be split
// apart by an idle timeout (idle >= 60s, enforced by projects_idle_timeout_check),
// so only each minute's first and last event can influence period boundaries.
// Per (kind, minute) bucket we emit the MIN(time) row carrying the bucket's
// event count, plus a zero-count MAX(time) row when distinct. Folding these
// yields byte-identical periods to folding every row, while bounding the row
// count at O(active minutes) regardless of how chatty a source is.
// CROSS JOIN pins the event table as the outer loop so SQLite range-scans the
// covering time index and probes the junction PK per in-range row. Left free
// (plain JOIN), the stats-less planner tends to start from the junction
// instead, enumerating the project's entire attribution history on every
// resolve — O(lifetime events) rather than O(events in window), which defeats
// checkpointing. Benchmarked at 3M attributions: ~59ms vs ~292ms per month
// window, and the forced shape stays flat as history grows.
const LIGHT_EVENTS_SQL = `
WITH ev(time, kind) AS (
  SELECT fc.time, 'file_change'
    FROM file_changes fc
    CROSS JOIN project_file_changes pfc
      ON pfc.file_change_id = fc.id AND pfc.project_id = :projectId
   WHERE fc.time >= :start AND fc.time <= :end
  UNION ALL
  SELECT wv.time, 'website_visit'
    FROM website_visits wv
    CROSS JOIN project_website_visits pwv
      ON pwv.website_visit_id = wv.id AND pwv.project_id = :projectId
   WHERE wv.time >= :start AND wv.time <= :end
  UNION ALL
  SELECT c.time, 'commit'
    FROM commits c
    CROSS JOIN project_commits pc
      ON pc.commit_id = c.id AND pc.project_id = :projectId
   WHERE c.time >= :start AND c.time <= :end
),
buckets AS (
  SELECT kind, MIN(time) AS first_time, MAX(time) AS last_time, COUNT(*) AS n
    FROM ev
   GROUP BY kind, substr(time, 1, 16)
)
SELECT first_time AS time, kind, n FROM buckets
UNION ALL
SELECT last_time AS time, kind, 0 AS n FROM buckets WHERE last_time <> first_time
ORDER BY time ASC
`;

function fetchLightEvents(
  projectId: number,
  fetchStart: string,
  windowEnd: string,
): LightEvent[] {
  return sqlite
    .prepare(LIGHT_EVENTS_SQL)
    .all({ projectId, start: fetchStart, end: windowEnd }) as LightEvent[];
}

function fetchFullEvents(
  projectId: number,
  fetchStart: string,
  windowEnd: string,
): EventRow[] {
  const built = buildEventsRangeQuery(projectId, {
    start: fetchStart,
    end: windowEnd,
  });
  const rows = sqlite.prepare(built.sql).all(...built.params) as {
    id: number;
    kind: EventKind;
    time: string;
    payload: string;
  }[];
  return rows.map(flattenEventRow) as EventRow[];
}
