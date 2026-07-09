import { and, eq, sql } from 'drizzle-orm';

import { db } from '../../db/client';
import {
  browserProfiles,
  projectBrowserProfiles,
  projectWebsiteVisits,
  urlRules,
  websiteVisits,
  type UrlRule,
} from '../../db/schema';
import { invalidateCheckpointMonths } from '../../events/checkpoints';
import { matchesRule } from '../../events/url-matcher';
import {
  chromeTimeToIso,
  readMaxVisitId,
  readVisitsAfter,
} from './chrome-history-reader';

function setProfileCursor(profileId: number, cursor: string): void {
  db.update(browserProfiles)
    .set({ syncCursor: cursor, lastSyncedAt: sql`(datetime('now'))` })
    .where(eq(browserProfiles.id, profileId))
    .run();
}

export async function syncBrowserProfile(
  profileId: number,
): Promise<{ imported: number }> {
  const profile = db
    .select({
      id: browserProfiles.id,
      path: browserProfiles.path,
      syncCursor: browserProfiles.syncCursor,
    })
    .from(browserProfiles)
    .where(eq(browserProfiles.id, profileId))
    .get();
  if (!profile) return { imported: 0 };

  if (profile.syncCursor === null) {
    const maxId = readMaxVisitId(profile.path);
    if (maxId === null) return { imported: 0 };
    setProfileCursor(profileId, String(maxId));
    return { imported: 0 };
  }

  const cursor = Number(profile.syncCursor);
  const rows = readVisitsAfter(profile.path, cursor);
  if (rows === null) return { imported: 0 };
  if (rows.length === 0) return { imported: 0 };

  const pairs = db
    .select({
      pbpId: projectBrowserProfiles.id,
      projectId: projectBrowserProfiles.projectId,
    })
    .from(projectBrowserProfiles)
    .where(eq(projectBrowserProfiles.browserProfileId, profileId))
    .all();

  const rulesByPbp = new Map<number, UrlRule[]>();
  for (const p of pairs) {
    const list = db
      .select()
      .from(urlRules)
      .where(eq(urlRules.projectBrowserProfileId, p.pbpId))
      .all();
    rulesByPbp.set(p.pbpId, list);
  }

  let maxVisitId = cursor;

  const imported = db.transaction((tx) => {
    let count = 0;
    // Attribution inserts into a closed month (retroactive import) stale that
    // month's checkpoints; fresh visits land in the open month and are no-ops.
    const attributed: { projectId: number; time: string }[] = [];
    for (const r of rows) {
      const isoTime = chromeTimeToIso(r.visit_time);

      const inserted = tx
        .insert(websiteVisits)
        .values({
          name: r.title ?? null,
          url: r.url,
          time: isoTime,
          browserProfileId: profileId,
        })
        .onConflictDoNothing()
        .returning({ id: websiteVisits.id })
        .get();

      let visitId: number;
      if (inserted) {
        visitId = inserted.id;
        count++;
      } else {
        const existing = tx
          .select({ id: websiteVisits.id })
          .from(websiteVisits)
          .where(
            and(
              eq(websiteVisits.browserProfileId, profileId),
              eq(websiteVisits.url, r.url),
              eq(websiteVisits.time, isoTime),
            ),
          )
          .get();
        if (!existing) continue;
        visitId = existing.id;
      }

      for (const pair of pairs) {
        const rules = rulesByPbp.get(pair.pbpId) ?? [];
        if (rules.length === 0) continue;
        if (rules.some((rule) => matchesRule(r.url, rule))) {
          const res = tx
            .insert(projectWebsiteVisits)
            .values({ projectId: pair.projectId, websiteVisitId: visitId })
            .onConflictDoNothing()
            .run();
          if (res.changes > 0) {
            attributed.push({ projectId: pair.projectId, time: isoTime });
          }
        }
      }

      if (r.id > maxVisitId) maxVisitId = r.id;
    }
    invalidateCheckpointMonths(attributed, tx);
    return count;
  });

  setProfileCursor(profileId, String(maxVisitId));
  return { imported };
}
