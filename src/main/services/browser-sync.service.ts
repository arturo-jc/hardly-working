import Database from 'better-sqlite3';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq, sql } from 'drizzle-orm';

import { db } from '../../core/db/client';
import {
  browserProfiles,
  projectBrowserProfiles,
  projectWebsiteVisits,
  urlRules,
  websiteVisits,
  type UrlRule,
} from '../../core/db/schema';
import { matchesRule } from '../../core/events/url-matcher';

type ChromeVisitRow = {
  id: number;
  url: string;
  title: string | null;
  visit_time: number;
};

const WINDOWS_EPOCH_OFFSET_US = 11644473600n * 1_000_000n;

function chromeTimeToIso(visitTimeUs: number | bigint): string {
  const us = BigInt(visitTimeUs);
  const unixMs = Number((us - WINDOWS_EPOCH_OFFSET_US) / 1000n);
  return new Date(unixMs).toISOString();
}

// ── History snapshot ────────────────────────────────────────────────────

function copyHistorySnapshot(profilePath: string): {
  dbPath: string;
  cleanup: () => void;
} {
  const historyPath = join(profilePath, 'History');
  if (!existsSync(historyPath)) {
    throw new Error(`browser-sync: History file not found at ${historyPath}`);
  }
  const tmpDir = mkdtempSync(join(tmpdir(), 'hw-browser-sync-'));
  const target = join(tmpDir, 'History');
  copyFileSync(historyPath, target);
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const side = historyPath + suffix;
    if (existsSync(side)) {
      try {
        copyFileSync(side, target + suffix);
      } catch {
        // Non-fatal; the main DB file alone is usually enough.
      }
    }
  }
  return {
    dbPath: target,
    cleanup: () => {
      try {
        rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup.
      }
    },
  };
}

// ── Sync entry point ────────────────────────────────────────────────────

function readMaxVisitId(snapshotDbPath: string): number {
  const src = new Database(snapshotDbPath, {
    readonly: true,
    fileMustExist: true,
  });
  try {
    const row = src
      .prepare<[], { max_id: number | null }>(`SELECT MAX(id) AS max_id FROM visits`)
      .get();
    return row?.max_id ?? 0;
  } finally {
    src.close();
  }
}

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
    let snapshot: ReturnType<typeof copyHistorySnapshot>;
    try {
      snapshot = copyHistorySnapshot(profile.path);
    } catch {
      return { imported: 0 };
    }
    try {
      const maxId = readMaxVisitId(snapshot.dbPath);
      setProfileCursor(profileId, String(maxId));
    } finally {
      snapshot.cleanup();
    }
    return { imported: 0 };
  }

  const cursor = Number(profile.syncCursor);

  let snapshot: ReturnType<typeof copyHistorySnapshot>;
  try {
    snapshot = copyHistorySnapshot(profile.path);
  } catch {
    return { imported: 0 };
  }

  let rows: ChromeVisitRow[];
  try {
    const src = new Database(snapshot.dbPath, {
      readonly: true,
      fileMustExist: true,
    });
    try {
      rows = src
        .prepare<
          [number],
          ChromeVisitRow
        >(
          `SELECT v.id AS id, u.url AS url, u.title AS title, v.visit_time AS visit_time
             FROM visits v
             JOIN urls u ON u.id = v.url
            WHERE v.id > ?
            ORDER BY v.id ASC`,
        )
        .all(cursor);
    } finally {
      src.close();
    }
  } finally {
    snapshot.cleanup();
  }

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
          tx.insert(projectWebsiteVisits)
            .values({ projectId: pair.projectId, websiteVisitId: visitId })
            .onConflictDoNothing()
            .run();
        }
      }

      if (r.id > maxVisitId) maxVisitId = r.id;
    }
    return count;
  });

  setProfileCursor(profileId, String(maxVisitId));
  return { imported };
}
