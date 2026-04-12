import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { db } from '../db.js';

const execFileP = promisify(execFile);

// Field/record separators chosen to avoid colliding with anything `git log`
// will produce inside subjects/bodies. Picked these specifically so we don't
// have to deal with shell quoting or JSON-escaping commit messages.
const FIELD_SEP = '\x1f';
const RECORD_SEP = '\x1e';

const selectRepo = db.prepare<
  [number],
  { id: number; path: string; sync_cursor: string | null }
>(`SELECT id, path, sync_cursor FROM repos WHERE id = ?`);

const updateRepoCursor = db.prepare(
  `UPDATE repos
      SET sync_cursor = ?, last_synced_at = datetime('now')
    WHERE id = ?`,
);

const insertCommit = db.prepare(
  `INSERT OR IGNORE INTO commits (hash, message, description, time, repo_id, extra)
   VALUES (?, ?, ?, ?, ?, '{}')`,
);

const insertCommitAttribution = db.prepare(
  `INSERT OR IGNORE INTO project_commits (project_id, commit_id)
   SELECT pr.project_id, ?
     FROM project_repos pr
    WHERE pr.repo_id = ?`,
);

async function gitExec(repoPath: string, args: string[]): Promise<string> {
  const { stdout } = await execFileP('git', ['-C', repoPath, ...args], {
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

async function getHead(repoPath: string): Promise<string | null> {
  try {
    const out = await gitExec(repoPath, ['rev-parse', '--verify', 'HEAD']);
    return out.trim() || null;
  } catch {
    // No commits yet, broken HEAD, etc. Treat as "nothing to sync."
    return null;
  }
}

async function commitExists(repoPath: string, hash: string): Promise<boolean> {
  try {
    await gitExec(repoPath, ['cat-file', '-e', `${hash}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

interface ParsedCommit {
  hash: string;
  isoTime: string;
  subject: string;
  body: string;
}

function parseLog(stdout: string): ParsedCommit[] {
  const records = stdout.split(RECORD_SEP);
  const out: ParsedCommit[] = [];
  for (const raw of records) {
    const r = raw.replace(/^\n+/, '');
    if (!r) continue;
    const [hash, isoTime, subject, body = ''] = r.split(FIELD_SEP);
    if (!hash || !isoTime || subject === undefined) continue;
    // Normalize to UTC so all event timestamps sort correctly alongside
    // file-change and browser-visit times (which are already UTC).
    const utcTime = new Date(isoTime).toISOString();
    out.push({ hash, isoTime: utcTime, subject, body });
  }
  return out;
}

/**
 * Pull new commits on the repo's current branch since the stored cursor.
 *
 * When a repo is first linked (no cursor), we don't backfill history —
 * we just plant the cursor at the current HEAD so future syncs pick up
 * only commits that land after the repo was added. This mirrors the file
 * watcher's `ignoreInitial: true` behaviour.
 *
 * If the cursor exists but is no longer reachable (force-push, rebase),
 * we re-scan from HEAD and rely on the unique `(repo_id, hash)` index
 * to drop dupes.
 */
export async function syncRepo(repoId: number): Promise<{ imported: number }> {
  const repo = selectRepo.get(repoId);
  if (!repo) return { imported: 0 };

  const head = await getHead(repo.path);
  if (!head) return { imported: 0 };

  // First time seeing this repo — plant the cursor at HEAD without
  // importing anything, just like the file watcher starts watching
  // from "now" rather than replaying the filesystem's past.
  if (repo.sync_cursor === null || repo.sync_cursor.length === 0) {
    updateRepoCursor.run(head, repoId);
    return { imported: 0 };
  }

  const useCursor = await commitExists(repo.path, repo.sync_cursor);

  // Fast-forward range when we have a usable cursor; otherwise full
  // HEAD-reachable history. The unique index keeps the full re-scan safe.
  const range = useCursor ? `${repo.sync_cursor}..HEAD` : 'HEAD';
  const format = `%H${FIELD_SEP}%aI${FIELD_SEP}%s${FIELD_SEP}%b${RECORD_SEP}`;

  let stdout: string;
  try {
    stdout = await gitExec(repo.path, ['log', `--pretty=format:${format}`, range]);
  } catch {
    // Range invalid (e.g. cursor not in graph anymore even though
    // commitExists said it was) — bail without touching the cursor.
    return { imported: 0 };
  }

  const parsed = parseLog(stdout);

  if (parsed.length === 0) {
    // Nothing new, but record that we checked. Advancing the cursor to the
    // observed HEAD is safe because we know HEAD is reachable.
    updateRepoCursor.run(head, repoId);
    return { imported: 0 };
  }

  const importTx = db.transaction((items: ParsedCommit[]) => {
    let imported = 0;
    for (const it of items) {
      const result = insertCommit.run(
        it.hash,
        it.subject,
        it.body,
        it.isoTime,
        repoId,
      );
      let commitId: number;
      if (result.changes > 0) {
        commitId = Number(result.lastInsertRowid);
        imported++;
      } else {
        // Already imported on a previous run; still attempt attribution in
        // case a project was linked to this repo after the commit landed.
        const row = db
          .prepare<[number, string], { id: number }>(
            `SELECT id FROM commits WHERE repo_id = ? AND hash = ?`,
          )
          .get(repoId, it.hash);
        if (!row) continue;
        commitId = row.id;
      }
      insertCommitAttribution.run(commitId, repoId);
    }
    return imported;
  });

  const imported = importTx(parsed);
  updateRepoCursor.run(head, repoId);
  return { imported };
}
