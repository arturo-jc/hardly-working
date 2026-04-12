import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { db } from '../db';

const execFileP = promisify(execFile);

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
    const utcTime = new Date(isoTime).toISOString();
    out.push({ hash, isoTime: utcTime, subject, body });
  }
  return out;
}

export async function syncRepo(repoId: number): Promise<{ imported: number }> {
  const repo = selectRepo.get(repoId);
  if (!repo) return { imported: 0 };

  const head = await getHead(repo.path);
  if (!head) return { imported: 0 };

  if (repo.sync_cursor === null || repo.sync_cursor.length === 0) {
    updateRepoCursor.run(head, repoId);
    return { imported: 0 };
  }

  const useCursor = await commitExists(repo.path, repo.sync_cursor);

  const range = useCursor ? `${repo.sync_cursor}..HEAD` : 'HEAD';
  const format = `%H${FIELD_SEP}%aI${FIELD_SEP}%s${FIELD_SEP}%b${RECORD_SEP}`;

  let stdout: string;
  try {
    stdout = await gitExec(repo.path, ['log', `--pretty=format:${format}`, range]);
  } catch {
    return { imported: 0 };
  }

  const parsed = parseLog(stdout);

  if (parsed.length === 0) {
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
