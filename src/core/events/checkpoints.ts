import { and, eq, inArray, ne, sql } from 'drizzle-orm';

import { db, type DbExecutor } from '../db/client';
import { activityCheckpoints } from '../db/schema';

// Checkpoint rows cache per-project activity totals for closed local calendar
// days (see activityCheckpoints in db/schema.ts). This module owns cache
// persistence and invalidation policy; total orchestration lives in
// activity-totals.ts.

// Upper bound on projects.idle_timeout_seconds, enforced by updateProject
// validation (which imports it from here to avoid an import cycle). It doubles
// as the checkpoint adjacency margin below: the resolver fetches idle_timeout
// past both window edges, so an event within idle of a day boundary can
// change the *adjacent* day's total (a period crossing the boundary may
// appear, extend, or retract). Invalidating by the maximum idle stays correct
// for every project without a per-project lookup.
export const MAX_IDLE_TIMEOUT_SECONDS = 14400;
const ADJACENCY_MARGIN_MS = MAX_IDLE_TIMEOUT_SECONDS * 1000;

export function currentTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function localDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function invalidateProjectCheckpoints(
  projectId: number,
  executor: DbExecutor = db,
): void {
  executor
    .delete(activityCheckpoints)
    .where(eq(activityCheckpoints.projectId, projectId))
    .run();
}

// Drop every closed day touched by an attributed event itself or by its maximum
// idle margin. Days at/after the current one never have rows, so those are
// filtered out — the common ingest case of a fresh event away from midnight is
// a pure in-memory no-op.
export function invalidateCheckpointDays(
  entries: { projectId: number; time: string }[],
  executor: DbExecutor = db,
): void {
  if (entries.length === 0) return;
  const currentKey = localDayKey(Date.now());
  const byProject = new Map<number, Set<string>>();
  for (const e of entries) {
    const ms = Date.parse(e.time);
    if (!Number.isFinite(ms)) continue;
    for (const candidate of [
      ms - ADJACENCY_MARGIN_MS,
      ms,
      ms + ADJACENCY_MARGIN_MS,
    ]) {
      const key = localDayKey(candidate);
      if (key >= currentKey) continue;
      let days = byProject.get(e.projectId);
      if (!days) {
        days = new Set();
        byProject.set(e.projectId, days);
      }
      days.add(key);
    }
  }
  for (const [projectId, days] of byProject) {
    executor
      .delete(activityCheckpoints)
      .where(
        and(
          eq(activityCheckpoints.projectId, projectId),
          inArray(activityCheckpoints.day, [...days]),
        ),
      )
      .run();
  }
}

// Loads a project's cached day totals, purging rows computed under a
// different system timezone first (their day boundaries no longer match).
export function getProjectCheckpoints(
  projectId: number,
  timezone: string,
): Map<string, number> {
  db.delete(activityCheckpoints)
    .where(
      and(
        eq(activityCheckpoints.projectId, projectId),
        ne(activityCheckpoints.timezone, timezone),
      ),
    )
    .run();
  const rows = db
    .select({
      day: activityCheckpoints.day,
      totalSeconds: activityCheckpoints.totalSeconds,
    })
    .from(activityCheckpoints)
    .where(eq(activityCheckpoints.projectId, projectId))
    .all();
  return new Map(rows.map((r) => [r.day, r.totalSeconds]));
}

export type DailyCheckpoint = { day: string; totalSeconds: number };

export function putCheckpoints(
  projectId: number,
  timezone: string,
  checkpoints: DailyCheckpoint[],
): void {
  if (checkpoints.length === 0) return;
  db.transaction((tx) => {
    for (const checkpoint of checkpoints) {
      tx.insert(activityCheckpoints)
        .values({ projectId, timezone, ...checkpoint })
        .onConflictDoUpdate({
          target: [activityCheckpoints.projectId, activityCheckpoints.day],
          set: {
            timezone,
            totalSeconds: checkpoint.totalSeconds,
            computedAt: sql`(datetime('now'))`,
          },
        })
        .run();
    }
  });
}
