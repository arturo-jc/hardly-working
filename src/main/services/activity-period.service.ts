import { and, eq, gte, lte, sql } from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/sqlite-core';

import { db } from '../../core/db/client';
import {
  commits,
  fileChanges,
  projectCommits,
  projectFileChanges,
  projectWebsiteVisits,
  projects,
  websiteVisits,
} from '../../core/db/schema';
import { toIsoUtc } from '../../core/db/datetime';
import type {
  ActivityPeriod,
  ResolveActivityPeriodsResponse,
} from '../../shared/types/activity-period';
import type { EventKind } from '../../shared/types/event';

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

  const events = unionAll(fileChangeEvents, websiteVisitEvents, commitEvents)
    .orderBy(sql`time asc`)
    .all();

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
