import { eq } from 'drizzle-orm';

import { db } from '../db/client';
import { toIsoUtc } from '../db/datetime';
import { projects } from '../db/schema';
import type {
  ActivityPeriod,
  ActivityTotalsByProjectResponse,
} from '../../shared/types/activity-period';
import { resolveActivityPeriods } from './activity-periods';
import {
  currentTimezone,
  getProjectCheckpoints,
  putCheckpoint,
} from './checkpoints';

function sumDurations(periods: ActivityPeriod[]): number {
  return periods.reduce((total, period) => total + period.durationSeconds, 0);
}

export function resolveTotalDuration(
  projectId: number,
  start: string | null,
  end: string,
): { totalSeconds: number } {
  if (start === null) return resolveLifetimeTotal(projectId, end);
  return {
    totalSeconds: sumDurations(
      resolveActivityPeriods(projectId, start, end).periods,
    ),
  };
}

// Lifetime total = cached closed-local-month totals plus a live fold of the
// open remainder. Month windows tile the requested lifetime edge-to-edge;
// resolveActivityPeriods supplies the boundary-safe window totals.
function resolveLifetimeTotal(
  projectId: number,
  end: string,
): { totalSeconds: number } {
  const row = db
    .select({ createdAt: projects.createdAt })
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!row) throw new Error('project not found');
  const createdMs = Date.parse(toIsoUtc(row.createdAt));
  const endMs = Date.parse(end);
  if (!Number.isFinite(endMs)) throw new Error('invalid window range');

  const timezone = currentTimezone();
  const cached = getProjectCheckpoints(projectId, timezone);
  const closedLimitMs = Math.min(endMs, Date.now());
  const created = new Date(createdMs);
  let year = created.getFullYear();
  let month = created.getMonth();
  let totalSeconds = 0;
  let liveStartMs: number;

  for (;;) {
    const monthStartMs = new Date(year, month, 1).getTime();
    const monthEndMs = new Date(year, month + 1, 1).getTime();
    if (monthEndMs > closedLimitMs) {
      liveStartMs = Math.max(monthStartMs, createdMs);
      break;
    }
    const key = `${year}-${String(month + 1).padStart(2, '0')}`;
    let seconds = cached.get(key);
    if (seconds === undefined) {
      seconds = sumDurations(
        resolveActivityPeriods(
          projectId,
          new Date(Math.max(monthStartMs, createdMs)).toISOString(),
          new Date(monthEndMs).toISOString(),
        ).periods,
      );
      putCheckpoint(projectId, key, timezone, seconds);
    }
    totalSeconds += seconds;
    month += 1;
    if (month === 12) {
      month = 0;
      year += 1;
    }
  }

  if (endMs >= liveStartMs) {
    totalSeconds += sumDurations(
      resolveActivityPeriods(
        projectId,
        new Date(liveStartMs).toISOString(),
        end,
      ).periods,
    );
  }
  return { totalSeconds };
}

export function resolveTotalsByProject(
  start: string | null,
  end: string,
): ActivityTotalsByProjectResponse {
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
    totals: rows.map((project) => ({
      projectId: project.id,
      name: project.name,
      totalSeconds: resolveTotalDuration(project.id, start, end).totalSeconds,
      hourlyRateCents: project.hourlyRateCents,
      currencyCode: project.currencyCode,
    })),
  };
}
