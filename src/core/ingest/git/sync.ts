import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { and, eq, sql } from 'drizzle-orm';

import { db, sqlite } from '../../db/client';
import { commits, repos } from '../../db/schema';
import { invalidateCheckpointMonths } from '../../events/checkpoints';

const execFileP = promisify(execFile);

const FIELD_SEP = '\x1f';
const RECORD_SEP = '\x1e';

// Attribute a commit to every project that (a) links this repo AND
// (b) has at least one linked directory that contains one of the
// commit's touched file paths. Directories filter commit attribution.
// json_each is SQLite-specific; kept as raw SQL. RETURNING reports which
// projects actually gained an attribution, for checkpoint invalidation.
const insertCommitAttribution = sqlite.prepare(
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
      )
   RETURNING project_id`,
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

function setRepoCursor(repoId: number, cursor: string): void {
  db.update(repos)
    .set({ syncCursor: cursor, lastSyncedAt: sql`(datetime('now'))` })
    .where(eq(repos.id, repoId))
    .run();
}

export async function syncRepo(repoId: number): Promise<{ imported: number }> {
  const repo = db
    .select({ id: repos.id, path: repos.path, syncCursor: repos.syncCursor })
    .from(repos)
    .where(eq(repos.id, repoId))
    .get();
  if (!repo) return { imported: 0 };

  const head = await getHead(repo.path);
  if (!head) return { imported: 0 };

  if (repo.syncCursor === null || repo.syncCursor.length === 0) {
    setRepoCursor(repoId, head);
    return { imported: 0 };
  }

  const useCursor = await commitExists(repo.path, repo.syncCursor);

  const range = useCursor ? `${repo.syncCursor}..HEAD` : 'HEAD';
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
    setRepoCursor(repoId, head);
    return { imported: 0 };
  }

  const imported = db.transaction((tx) => {
    let count = 0;
    // Commit times are author-supplied and often predate the sync (backfill,
    // rebases) — any attribution landing in a closed month stales its checkpoint.
    const attributed: { projectId: number; time: string }[] = [];
    for (const it of parsed) {
      const inserted = tx
        .insert(commits)
        .values({
          hash: it.hash,
          message: it.subject,
          description: it.body,
          time: it.isoTime,
          repoId,
        })
        .onConflictDoNothing()
        .returning({ id: commits.id })
        .get();

      let commitId: number;
      if (inserted) {
        commitId = inserted.id;
        count++;
      } else {
        const existing = tx
          .select({ id: commits.id })
          .from(commits)
          .where(and(eq(commits.repoId, repoId), eq(commits.hash, it.hash)))
          .get();
        if (!existing) continue;
        commitId = existing.id;
      }

      const files = filesByHash.get(it.hash) ?? [];
      if (files.length === 0) continue;
      const absolute = files.map((f) => join(repo.path, f));
      const rows = insertCommitAttribution.all(
        commitId,
        repoId,
        JSON.stringify(absolute),
      ) as { project_id: number }[];
      for (const r of rows) {
        attributed.push({ projectId: r.project_id, time: it.isoTime });
      }
    }
    invalidateCheckpointMonths(attributed, tx);
    return count;
  });

  setRepoCursor(repoId, head);
  return { imported };
}
