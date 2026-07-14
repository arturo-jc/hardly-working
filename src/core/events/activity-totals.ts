import { eq } from 'drizzle-orm';

import { db } from '../db/client';
import { toIsoUtc } from '../db/datetime';
import { projects } from '../db/schema';
import type {
  ActivityPeriod,
  DailyActivityTotalsResponse,
  ActivityTotalsByProjectResponse,
} from '../../shared/types/activity-period';
import { resolveActivityPeriods } from './activity-periods';
import {
  currentTimezone,
  getProjectCheckpoints,
  localDayKey,
  putCheckpoints,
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

type LocalDay = { key: string; startMs: number; endMs: number };

function localDayStart(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function nextLocalDayStart(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

function enumerateClosedDays(startMs: number, limitMs: number): LocalDay[] {
  const days: LocalDay[] = [];
  for (let dayStartMs = startMs; ; ) {
    const dayEndMs = nextLocalDayStart(dayStartMs);
    if (dayEndMs > limitMs) break;
    days.push({ key: localDayKey(dayStartMs), startMs: dayStartMs, endMs: dayEndMs });
    dayStartMs = dayEndMs;
  }
  return days;
}

function totalsByDay(periods: ActivityPeriod[], days: LocalDay[]): Map<string, number> {
  const totals = new Map(days.map((day) => [day.key, 0]));
  for (const day of days) {
    let seconds = 0;
    for (const period of periods) {
      const overlapMs = Math.max(
        0,
        Math.min(Date.parse(period.end), day.endMs) -
          Math.max(Date.parse(period.start), day.startMs),
      );
      seconds += overlapMs / 1000;
    }
    totals.set(day.key, seconds);
  }
  return totals;
}

function sameLocalMonth(a: LocalDay, b: LocalDay): boolean {
  return a.key.slice(0, 7) === b.key.slice(0, 7);
}

function fillMissingDays(
  projectId: number,
  timezone: string,
  cached: Map<string, number>,
  days: LocalDay[],
): void {
  for (let i = 0; i < days.length; ) {
    const day = days[i];
    if (cached.has(day.key)) {
      i += 1;
      continue;
    }
    const batch = [day];
    let j = i + 1;
    while (
      j < days.length &&
      !cached.has(days[j].key) &&
      sameLocalMonth(day, days[j])
    ) {
      batch.push(days[j]);
      j += 1;
    }
    const periods = resolveActivityPeriods(
      projectId,
      new Date(batch[0].startMs).toISOString(),
      new Date(batch.at(-1)!.endMs).toISOString(),
    ).periods;
    const computed = totalsByDay(periods, batch);
    const writes = batch.map((item) => ({
      day: item.key,
      totalSeconds: computed.get(item.key)!,
    }));
    putCheckpoints(projectId, timezone, writes);
    for (const write of writes) cached.set(write.day, write.totalSeconds);
    i = j;
  }
}

// Lifetime total = cached whole closed-local-day totals plus live partial
// edges. Missing days are resolved in contiguous, month-bounded batches and
// split after the resolver fold; storage granularity does not dictate query
// granularity.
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
  if (endMs <= createdMs) return { totalSeconds: 0 };

  const timezone = currentTimezone();
  const cached = getProjectCheckpoints(projectId, timezone);
  const todayStartMs = localDayStart(Date.now());
  const closedLimitMs = Math.min(endMs, todayStartMs);
  const createdDayStartMs = localDayStart(createdMs);
  const cacheStartMs =
    createdMs === createdDayStartMs ? createdMs : nextLocalDayStart(createdMs);
  const days = enumerateClosedDays(cacheStartMs, closedLimitMs);
  let totalSeconds = 0;
  fillMissingDays(projectId, timezone, cached, days);
  for (const day of days) totalSeconds += cached.get(day.key)!;

  const prefixEndMs = Math.min(cacheStartMs, endMs);
  if (prefixEndMs > createdMs) {
    totalSeconds += sumDurations(
      resolveActivityPeriods(
        projectId,
        new Date(createdMs).toISOString(),
        new Date(prefixEndMs).toISOString(),
      ).periods,
    );
  }
  const cachedEndMs = days.at(-1)?.endMs ?? prefixEndMs;
  const tailStartMs = Math.max(createdMs, cachedEndMs);
  if (endMs > tailStartMs) {
    totalSeconds += sumDurations(
      resolveActivityPeriods(projectId, new Date(tailStartMs).toISOString(), end)
        .periods,
    );
  }
  return { totalSeconds };
}

export function resolveDailyTotals(
  projectId: number,
  start: string,
  end: string,
): DailyActivityTotalsResponse {
  const row = db
    .select({ createdAt: projects.createdAt })
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!row) throw new Error('project not found');
  const createdMs = Date.parse(toIsoUtc(row.createdAt));
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    throw new Error('invalid window range');
  }
  if (endMs <= startMs) return { totals: [] };

  const timezone = currentTimezone();
  const cached = getProjectCheckpoints(projectId, timezone);
  const todayStartMs = localDayStart(Date.now());
  const days: LocalDay[] = [];
  for (let dayStartMs = localDayStart(startMs); dayStartMs < endMs; ) {
    const dayEndMs = nextLocalDayStart(dayStartMs);
    days.push({ key: localDayKey(dayStartMs), startMs: dayStartMs, endMs: dayEndMs });
    dayStartMs = dayEndMs;
  }

  const cacheable = days.filter(
    (day) =>
      day.startMs >= startMs &&
      day.startMs >= createdMs &&
      day.endMs <= endMs &&
      day.endMs <= todayStartMs,
  );
  fillMissingDays(projectId, timezone, cached, cacheable);

  return {
    totals: days.map((day) => {
      const hit = cached.get(day.key);
      if (hit !== undefined && cacheable.includes(day)) {
        return { day: day.key, totalSeconds: hit };
      }
      const clipStartMs = Math.max(day.startMs, startMs, createdMs);
      const clipEndMs = Math.min(day.endMs, endMs);
      const totalSeconds =
        clipEndMs > clipStartMs
          ? sumDurations(
              resolveActivityPeriods(
                projectId,
                new Date(clipStartMs).toISOString(),
                new Date(clipEndMs).toISOString(),
              ).periods,
            )
          : 0;
      return { day: day.key, totalSeconds };
    }),
  };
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
