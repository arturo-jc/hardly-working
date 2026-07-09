import { and, eq, inArray, ne, sql } from 'drizzle-orm';

import { db } from '../db/client';
import { activityCheckpoints } from '../db/schema';

// Checkpoint rows cache per-project activity totals for closed local calendar
// months (see activityCheckpoints in db/schema.ts). This module owns table
// access only; the lifetime-total computation that consumes it lives in
// activity-periods.ts to avoid an import cycle.

// Accepts either the db handle or a transaction, so invalidations can ride the
// same transaction as the attribution change that triggers them.
type DbLike = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export function currentTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function localMonthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function invalidateProjectCheckpoints(
  projectId: number,
  executor: DbLike = db,
): void {
  executor
    .delete(activityCheckpoints)
    .where(eq(activityCheckpoints.projectId, projectId))
    .run();
}

// Drop the checkpoints of every closed month touched by attributed events at
// the given times. Months at/after the current one never have rows (they are
// still open), so entries there are filtered out — the common ingest case of
// a fresh event is a pure in-memory no-op.
export function invalidateCheckpointMonths(
  entries: { projectId: number; time: string }[],
  executor: DbLike = db,
): void {
  if (entries.length === 0) return;
  const currentKey = localMonthKey(Date.now());
  const byProject = new Map<number, Set<string>>();
  for (const e of entries) {
    const ms = Date.parse(e.time);
    if (!Number.isFinite(ms)) continue;
    const key = localMonthKey(ms);
    if (key >= currentKey) continue;
    let months = byProject.get(e.projectId);
    if (!months) {
      months = new Set();
      byProject.set(e.projectId, months);
    }
    months.add(key);
  }
  for (const [projectId, months] of byProject) {
    executor
      .delete(activityCheckpoints)
      .where(
        and(
          eq(activityCheckpoints.projectId, projectId),
          inArray(activityCheckpoints.month, [...months]),
        ),
      )
      .run();
  }
}

// Loads a project's cached month totals, purging rows computed under a
// different system timezone first (their month boundaries no longer match).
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
      month: activityCheckpoints.month,
      totalSeconds: activityCheckpoints.totalSeconds,
    })
    .from(activityCheckpoints)
    .where(eq(activityCheckpoints.projectId, projectId))
    .all();
  return new Map(rows.map((r) => [r.month, r.totalSeconds]));
}

export function putCheckpoint(
  projectId: number,
  month: string,
  timezone: string,
  totalSeconds: number,
): void {
  db.insert(activityCheckpoints)
    .values({ projectId, month, timezone, totalSeconds })
    .onConflictDoUpdate({
      target: [activityCheckpoints.projectId, activityCheckpoints.month],
      set: { timezone, totalSeconds, computedAt: sql`(datetime('now'))` },
    })
    .run();
}
