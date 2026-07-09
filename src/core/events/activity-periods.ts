import { and, eq, gte, lte, sql } from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/sqlite-core';

import { db, sqlite } from '../db/client';
import {
  commits,
  fileChanges,
  projectCommits,
  projectFileChanges,
  projectWebsiteVisits,
  projects,
  websiteVisits,
} from '../db/schema';
import { toIsoUtc } from '../db/datetime';
import {
  buildEventsRangeQuery,
  flattenEventRow,
} from '../db/queries/events.mjs';
import type {
  ActivityPeriod,
  ActivityTotalsByProjectResponse,
  ResolveActivityPeriodsOptions,
  ResolveActivityPeriodsResponse,
} from '../../shared/types/activity-period';
import type { EventKind, EventRow } from '../../shared/types/event';

type LightEvent = { time: string; kind: EventKind };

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

  const includeEvents = options.includeEvents === true;

  const events: (LightEvent | EventRow)[] = includeEvents
    ? fetchFullEvents(projectId, fetchStart, windowEnd)
    : fetchLightEvents(projectId, fetchStart, windowEnd);

  if (events.length === 0) return { periods: [] };

  const periods: ActivityPeriod[] = [];

  let groupStartMs = Date.parse(events[0].time);
  let groupEndMs = groupStartMs;
  let groupCounts = { file_change: 0, website_visit: 0, commit: 0 };
  let groupEvents: EventRow[] = [];
  groupCounts[events[0].kind]++;
  if (includeEvents) groupEvents.push(events[0] as EventRow);

  const flushGroup = () => {
    const rawEndMs = groupEndMs + trailingMs;
    if (rawEndMs < windowStartMs || groupStartMs > windowEndMs) return;

    const truncatedLeft = groupStartMs < windowStartMs;
    const truncatedRight = rawEndMs > windowEndMs;
    const start = truncatedLeft ? windowStart : new Date(groupStartMs).toISOString();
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
    groupCounts[event.kind]++;
    if (includeEvents) groupEvents.push(event as EventRow);
  }
  flushGroup();

  return { periods };
}

function fetchLightEvents(
  projectId: number,
  fetchStart: string,
  windowEnd: string,
): LightEvent[] {
  const fileChangeEvents = db
    .select({
      time: fileChanges.time,
      kind: sql<EventKind>`'file_change'`.as('kind'),
    })
    .from(projectFileChanges)
    .innerJoin(fileChanges, eq(fileChanges.id, projectFileChanges.fileChangeId))
    .where(
      and(
        eq(projectFileChanges.projectId, projectId),
        gte(fileChanges.time, fetchStart),
        lte(fileChanges.time, windowEnd),
      ),
    );

  const websiteVisitEvents = db
    .select({
      time: websiteVisits.time,
      kind: sql<EventKind>`'website_visit'`.as('kind'),
    })
    .from(projectWebsiteVisits)
    .innerJoin(websiteVisits, eq(websiteVisits.id, projectWebsiteVisits.websiteVisitId))
    .where(
      and(
        eq(projectWebsiteVisits.projectId, projectId),
        gte(websiteVisits.time, fetchStart),
        lte(websiteVisits.time, windowEnd),
      ),
    );

  const commitEvents = db
    .select({
      time: commits.time,
      kind: sql<EventKind>`'commit'`.as('kind'),
    })
    .from(projectCommits)
    .innerJoin(commits, eq(commits.id, projectCommits.commitId))
    .where(
      and(
        eq(projectCommits.projectId, projectId),
        gte(commits.time, fetchStart),
        lte(commits.time, windowEnd),
      ),
    );

  return unionAll(fileChangeEvents, websiteVisitEvents, commitEvents)
    .orderBy(sql`time asc`)
    .all();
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

export function resolveTotalDuration(
  projectId: number,
  start: string | null,
  end: string,
): { totalSeconds: number } {
  let resolvedStart: string;
  if (start === null) {
    const row = db
      .select({ createdAt: projects.createdAt })
      .from(projects)
      .where(eq(projects.id, projectId))
      .get();
    if (!row) throw new Error('project not found');
    resolvedStart = toIsoUtc(row.createdAt);
  } else {
    resolvedStart = start;
  }
  const { periods } = resolveActivityPeriods(projectId, resolvedStart, end);
  return {
    totalSeconds: periods.reduce((acc, p) => acc + p.durationSeconds, 0),
  };
}

export function resolveTotalsByProject(
  start: string,
  end: string,
): ActivityTotalsByProjectResponse {
  // id-ascending is the renderer's stable color-assignment order: a new
  // project appends at the end without repainting existing slices.
  const rows = db
    .select({
      id: projects.id,
      name: projects.name,
      hourlyRateCents: projects.hourlyRateCents,
      currencyCode: projects.currencyCode,
    })
    .from(projects)
    .orderBy(projects.id)
    .all();

  return {
    totals: rows.map((p) => ({
      projectId: p.id,
      name: p.name,
      totalSeconds: resolveTotalDuration(p.id, start, end).totalSeconds,
      hourlyRateCents: p.hourlyRateCents,
      currencyCode: p.currencyCode,
    })),
  };
}
