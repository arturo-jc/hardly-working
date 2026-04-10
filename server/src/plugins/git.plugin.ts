import type { FastifyPluginAsync } from 'fastify';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { simpleGit } from 'simple-git';

import { db } from '../db.js';

type Body = {
  repos: string[];
  start?: string;
  end?: string;
};

function isGitRepo(path: string): boolean {
  try {
    return statSync(path).isDirectory() && existsSync(join(path, '.git'));
  } catch {
    return false;
  }
}

const insertCommit = db.prepare(
  `INSERT OR IGNORE INTO commits (hash, message, description, time, repo, extra)
   VALUES (?, ?, ?, ?, ?, ?)`,
);

export const gitPlugin: FastifyPluginAsync = async (app) => {
  app.post<{ Body: Body }>('/api/import/git-commits', async (req, reply) => {
    const { repos, start, end } = req.body ?? { repos: [] };
    if (!Array.isArray(repos) || repos.length === 0) {
      return reply.code(400).send({ error: 'repos must be a non-empty array' });
    }
    const invalid = repos.filter((r) => !isGitRepo(r));
    if (invalid.length > 0) {
      return reply.code(400).send({ error: 'invalid git repo paths', invalid });
    }

    const results: { repo: string; imported: number }[] = [];
    for (const repo of repos) {
      const git = simpleGit(repo);
      const opts: Record<string, string | null> = {};
      if (start) opts['--after'] = start;
      if (end) opts['--before'] = end;
      const log = await git.log(opts);
      let imported = 0;
      for (const c of log.all) {
        const subjectAndBody = c.message ?? '';
        // simple-git puts the full message in `message` and body in `body` if present
        const subject = subjectAndBody.split('\n')[0];
        const body = (c as { body?: string }).body ?? '';
        const time = new Date(c.date).toISOString();
        const result = insertCommit.run(
          c.hash,
          subject,
          body,
          time,
          repo,
          JSON.stringify({
            author_name: c.author_name,
            author_email: c.author_email,
            refs: c.refs,
          }),
        );
        if (result.changes > 0) imported += 1;
      }
      results.push({ repo, imported });
    }

    return { results };
  });
};
