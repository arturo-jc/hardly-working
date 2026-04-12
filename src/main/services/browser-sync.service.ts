import Database from 'better-sqlite3';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { db, type UrlRuleRow } from '../db';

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

// ── Prepared statements ─────────────────────────────────────────────────

const selectProfile = db.prepare<
  [number],
  { id: number; path: string; sync_cursor: string | null }
>(`SELECT id, path, sync_cursor FROM browser_profiles WHERE id = ?`);

const updateProfileCursor = db.prepare(
  `UPDATE browser_profiles
      SET sync_cursor = ?, last_synced_at = datetime('now')
    WHERE id = ?`,
);

const insertVisit = db.prepare(
  `INSERT OR IGNORE INTO website_visits (name, url, time, browser_profile_id, extra)
   VALUES (?, ?, ?, ?, '{}')`,
);

const findVisit = db.prepare<[number, string, string], { id: number }>(
  `SELECT id FROM website_visits
    WHERE browser_profile_id = ? AND url = ? AND time = ?`,
);

const selectProjectProfilePairs = db.prepare<
  [number],
  { pbp_id: number; project_id: number }
>(
  `SELECT id AS pbp_id, project_id
     FROM project_browser_profiles
    WHERE browser_profile_id = ?`,
);

const selectRulesForPbp = db.prepare<[number], UrlRuleRow>(
  `SELECT id, project_browser_profile_id, pattern, match_type, created_at
     FROM url_rules
    WHERE project_browser_profile_id = ?`,
);

const insertProjectVisit = db.prepare(
  `INSERT OR IGNORE INTO project_website_visits (project_id, website_visit_id)
   VALUES (?, ?)`,
);

// ── URL-rule matching ───────────────────────────────────────────────────

function matchesRule(
  url: string,
  rule: { pattern: string; match_type: UrlRuleRow['match_type'] },
): boolean {
  const { pattern, match_type } = rule;
  switch (match_type) {
    case 'exact':
      return url === pattern;
    case 'prefix':
      return url.startsWith(pattern);
    case 'contains':
      return url.includes(pattern);
    case 'regex':
      try {
        return new RegExp(pattern).test(url);
      } catch {
        return false;
      }
    case 'domain': {
      try {
        const host = new URL(url).hostname;
        return host === pattern || host.endsWith('.' + pattern);
      } catch {
        return false;
      }
    }
  }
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

export async function syncBrowserProfile(
  profileId: number,
): Promise<{ imported: number }> {
  const profile = selectProfile.get(profileId);
  if (!profile) return { imported: 0 };

  if (profile.sync_cursor === null) {
    let snapshot: ReturnType<typeof copyHistorySnapshot>;
    try {
      snapshot = copyHistorySnapshot(profile.path);
    } catch {
      return { imported: 0 };
    }
    try {
      const maxId = readMaxVisitId(snapshot.dbPath);
      updateProfileCursor.run(String(maxId), profileId);
    } finally {
      snapshot.cleanup();
    }
    return { imported: 0 };
  }

  const cursor = Number(profile.sync_cursor);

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

  const pairs = selectProjectProfilePairs.all(profileId);
  const rulesByPbp = new Map<number, UrlRuleRow[]>();
  for (const p of pairs) {
    rulesByPbp.set(p.pbp_id, selectRulesForPbp.all(p.pbp_id));
  }

  let maxVisitId = cursor;

  const importTx = db.transaction(() => {
    let imported = 0;
    for (const r of rows) {
      const isoTime = chromeTimeToIso(r.visit_time);

      const insertResult = insertVisit.run(
        r.title ?? null,
        r.url,
        isoTime,
        profileId,
      );

      let visitId: number;
      if (insertResult.changes > 0) {
        visitId = Number(insertResult.lastInsertRowid);
        imported++;
      } else {
        const existing = findVisit.get(profileId, r.url, isoTime);
        if (!existing) continue;
        visitId = existing.id;
      }

      for (const pair of pairs) {
        const rules = rulesByPbp.get(pair.pbp_id) ?? [];
        if (rules.length === 0) continue;
        if (rules.some((rule) => matchesRule(r.url, rule))) {
          insertProjectVisit.run(pair.project_id, visitId);
        }
      }

      if (r.id > maxVisitId) maxVisitId = r.id;
    }
    return imported;
  });

  const imported = importTx();
  updateProfileCursor.run(String(maxVisitId), profileId);
  return { imported };
}
