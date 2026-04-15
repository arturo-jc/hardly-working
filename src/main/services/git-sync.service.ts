import { execFile } from 'node:child_process';
import { join } from 'node:path';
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

// Attribute a commit to every project that (a) links this repo AND
// (b) has at least one linked directory that contains one of the
// commit's touched file paths. Directories filter commit attribution.
const insertCommitAttribution = db.prepare(
  `INSERT OR IGNORE INTO project_commits (project_id, commit_id)
   SELECT DISTINCT pr.project_id, ?
     FROM project_repos pr
    WHERE pr.repo_id = ?
      AND EXISTS (
        SELECT 1
          FROM project_directories pd
          JOIN directories d ON d.id = pd.directory_id,
               json_each(?) tf
         WHERE pd.project_id = pr.project_id
           AND (tf.value = d.path OR tf.value LIKE d.path || '/%')
      )`,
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

function parseNameOnly(stdout: string): Map<string, string[]> {
  // Output chunks: each starts with a hash line, followed by zero or more
  // file paths, separated from the next by a blank line.
  const out = new Map<string, string[]>();
  const lines = stdout.split('\n');
  let current: { hash: string; files: string[] } | null = null;
  const hashRe = /^[0-9a-f]{40}$/;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line === '') {
      if (current) {
        out.set(current.hash, current.files);
        current = null;
      }
      continue;
    }
    if (hashRe.test(line)) {
      if (current) out.set(current.hash, current.files);
      current = { hash: line, files: [] };
    } else if (current) {
      current.files.push(line);
    }
  }
  if (current) out.set(current.hash, current.files);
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

  let metaOut: string;
  let filesOut: string;
  try {
    [metaOut, filesOut] = await Promise.all([
      gitExec(repo.path, ['log', `--pretty=format:${format}`, range]),
      gitExec(repo.path, ['log', '--pretty=format:%H', '--name-only', range]),
    ]);
  } catch {
    return { imported: 0 };
  }

  const parsed = parseLog(metaOut);
  const filesByHash = parseNameOnly(filesOut);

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

      const files = filesByHash.get(it.hash) ?? [];
      if (files.length === 0) continue;
      const absolute = files.map((f) => join(repo.path, f));
      insertCommitAttribution.run(commitId, repoId, JSON.stringify(absolute));
    }
    return imported;
  });

  const imported = importTx(parsed);
  updateRepoCursor.run(head, repoId);
  return { imported };
}
