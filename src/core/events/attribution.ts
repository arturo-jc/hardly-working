import { and, eq, inArray } from 'drizzle-orm';

import { db, type DbExecutor } from '../db/client';
import {
  commits,
  fileChanges,
  projectCommits,
  projectFileChanges,
  projectWebsiteVisits,
  websiteVisits,
} from '../db/schema';
import type { EventAttributionRef } from '../../shared/types/event';
import { isEventKind } from '../../shared/types/event';
import { invalidateCheckpointMonths } from './checkpoints';

export type AttributionChange = { projectId: number; time: string };

// Attribution mutations call this domain operation rather than depending on
// checkpoint storage directly. It owns the derived-data consequence and can
// evolve with activity-total invalidation policy.
export function recordAttributionChanges(
  changes: AttributionChange[],
  executor: DbExecutor = db,
): void {
  invalidateCheckpointMonths(changes, executor);
}

export function deleteEventAttributions(
  projectId: number,
  items: EventAttributionRef[],
): { deleted: number } {
  for (const item of items) {
    if (!isEventKind(item.kind)) throw new Error('invalid kind');
  }

  const deleted = db.transaction((tx) => {
    const ids = {
      file_change: items
        .filter((item) => item.kind === 'file_change')
        .map((item) => item.id),
      website_visit: items
        .filter((item) => item.kind === 'website_visit')
        .map((item) => item.id),
      commit: items
        .filter((item) => item.kind === 'commit')
        .map((item) => item.id),
    };
    const times: string[] = [];
    for (const [table, eventIds] of [
      [fileChanges, ids.file_change],
      [websiteVisits, ids.website_visit],
      [commits, ids.commit],
    ] as const) {
      if (eventIds.length === 0) continue;
      times.push(
        ...tx
          .select({ time: table.time })
          .from(table)
          .where(inArray(table.id, eventIds))
          .all()
          .map((row) => row.time),
      );
    }

    let count = 0;
    for (const item of items) {
      const [table, eventId] =
        item.kind === 'file_change'
          ? [projectFileChanges, projectFileChanges.fileChangeId]
          : item.kind === 'website_visit'
            ? [projectWebsiteVisits, projectWebsiteVisits.websiteVisitId]
            : [projectCommits, projectCommits.commitId];
      count += tx
        .delete(table)
        .where(and(eq(table.projectId, projectId), eq(eventId, item.id)))
        .run().changes;
    }
    recordAttributionChanges(
      times.map((time) => ({ projectId, time })),
      tx,
    );
    return count;
  });
  return { deleted };
}
