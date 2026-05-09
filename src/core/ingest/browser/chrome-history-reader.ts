import Database from 'better-sqlite3';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type ChromeVisitRow = {
  id: number;
  url: string;
  title: string | null;
  visit_time: number;
};

const WINDOWS_EPOCH_OFFSET_US = 11644473600n * 1_000_000n;

export function chromeTimeToIso(visitTimeUs: number | bigint): string {
  const us = BigInt(visitTimeUs);
  const unixMs = Number((us - WINDOWS_EPOCH_OFFSET_US) / 1000n);
  return new Date(unixMs).toISOString();
}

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

function withSnapshot<T>(profilePath: string, fn: (dbPath: string) => T): T | null {
  let snapshot: ReturnType<typeof copyHistorySnapshot>;
  try {
    snapshot = copyHistorySnapshot(profilePath);
  } catch {
    return null;
  }
  try {
    return fn(snapshot.dbPath);
  } finally {
    snapshot.cleanup();
  }
}

export function readMaxVisitId(profilePath: string): number | null {
  return withSnapshot(profilePath, (dbPath) => {
    const src = new Database(dbPath, { readonly: true, fileMustExist: true });
    try {
      const row = src
        .prepare<[], { max_id: number | null }>(`SELECT MAX(id) AS max_id FROM visits`)
        .get();
      return row?.max_id ?? 0;
    } finally {
      src.close();
    }
  });
}

export function readVisitsAfter(
  profilePath: string,
  cursor: number,
): ChromeVisitRow[] | null {
  return withSnapshot(profilePath, (dbPath) => {
    const src = new Database(dbPath, { readonly: true, fileMustExist: true });
    try {
      return src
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
  });
}
