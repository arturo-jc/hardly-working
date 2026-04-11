import type { FastifyPluginAsync } from 'fastify';
import { copyFileSync, existsSync, statSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import Database from 'better-sqlite3';

import { db, getBrowserConfig, setBrowserConfig } from '../db.js';

type Body = {
  profiles: string[];
  urls: string[];
  start?: string;
  end?: string;
};

function isValidProfile(path: string): boolean {
  try {
    if (!statSync(path).isDirectory()) return false;
    return existsSync(join(path, 'History'));
  } catch {
    return false;
  }
}

// Chrome stores `last_visit_time` and `visit_time` as microseconds since 1601-01-01 UTC.
// Unix epoch in those units is 11644473600 * 1_000_000.
const CHROME_EPOCH_OFFSET_US = 11644473600_000_000n;

function chromeTimeToISO(chromeMicros: number | bigint): string {
  const micros = typeof chromeMicros === 'bigint' ? chromeMicros : BigInt(chromeMicros);
  const unixMs = Number((micros - CHROME_EPOCH_OFFSET_US) / 1000n);
  return new Date(unixMs).toISOString();
}

const insertVisit = db.prepare(
  `INSERT OR IGNORE INTO website_visits (name, url, time, browser_profile_id, extra)
   VALUES (?, ?, ?, ?, ?)`,
);

type ChromeVisitRow = {
  url: string;
  title: string | null;
  visit_time: bigint;
  visit_count: number;
  transition: number;
};

export const browserPlugin: FastifyPluginAsync = async (app) => {
  app.get('/api/import/browser-history/config', async () => {
    return getBrowserConfig();
  });

  app.put<{ Body: { profiles: string[]; urls: string[] } }>(
    '/api/import/browser-history/config',
    async (req, reply) => {
      const { profiles, urls } = req.body ?? { profiles: [], urls: [] };
      if (!Array.isArray(profiles) || profiles.some((p) => typeof p !== 'string')) {
        return reply.code(400).send({ error: 'profiles must be an array of strings' });
      }
      if (!Array.isArray(urls) || urls.some((u) => typeof u !== 'string')) {
        return reply.code(400).send({ error: 'urls must be an array of strings' });
      }
      const invalid = profiles.filter((p) => !isValidProfile(p));
      if (invalid.length > 0) {
        return reply
          .code(400)
          .send({ error: 'one or more profile paths are not valid Chrome profiles', invalid });
      }
      setBrowserConfig({ profiles, urls });
      return getBrowserConfig();
    },
  );

  app.post<{ Body: Body }>('/api/import/browser-history', async (req, reply) => {
    const { profiles, urls, start, end } = req.body ?? { profiles: [], urls: [] };
    if (!Array.isArray(profiles) || profiles.length === 0) {
      return reply.code(400).send({ error: 'profiles must be a non-empty array' });
    }
    if (!Array.isArray(urls)) {
      return reply.code(400).send({ error: 'urls must be an array' });
    }
    const invalid = profiles.filter((p) => !isValidProfile(p));
    if (invalid.length > 0) {
      return reply.code(400).send({ error: 'invalid Chrome profile paths', invalid });
    }

    const results: { profile: string; imported: number }[] = [];

    for (const profile of profiles) {
      const tempDir = mkdtempSync(join(tmpdir(), 'hw-history-'));
      const tempPath = join(tempDir, 'History');
      let imported = 0;
      try {
        copyFileSync(join(profile, 'History'), tempPath);
        const chromeDb = new Database(tempPath, { readonly: true, fileMustExist: true });
        chromeDb.defaultSafeIntegers(true);

        const conditions: string[] = [];
        const params: unknown[] = [];
        if (urls.length > 0) {
          conditions.push(
            '(' + urls.map(() => 'urls.url LIKE ?').join(' OR ') + ')',
          );
          for (const u of urls) params.push(`%${u}%`);
        }
        if (start) {
          // start ISO -> Chrome microseconds
          const us = BigInt(new Date(start).getTime()) * 1000n + CHROME_EPOCH_OFFSET_US;
          conditions.push('visits.visit_time >= ?');
          params.push(us);
        }
        if (end) {
          const us = BigInt(new Date(end).getTime()) * 1000n + CHROME_EPOCH_OFFSET_US;
          conditions.push('visits.visit_time <= ?');
          params.push(us);
        }
        const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

        const stmt = chromeDb.prepare<unknown[], ChromeVisitRow>(`
          SELECT urls.url AS url, urls.title AS title, visits.visit_time AS visit_time,
                 urls.visit_count AS visit_count, visits.transition AS transition
          FROM visits
          JOIN urls ON urls.id = visits.url
          ${where}
          ORDER BY visits.visit_time ASC
        `);
        const rows = stmt.all(...params);

        const profileId = basename(profile);
        for (const r of rows) {
          insertVisit.run(
            r.title,
            r.url,
            chromeTimeToISO(r.visit_time),
            profileId,
            JSON.stringify({
              visit_count: Number(r.visit_count),
              transition: Number(r.transition),
              source_profile_path: profile,
            }),
          );
          imported += 1;
        }
        chromeDb.close();
      } finally {
        try {
          rmSync(tempDir, { recursive: true, force: true });
        } catch {
          /* ignore */
        }
      }
      results.push({ profile, imported });
    }

    return { results };
  });
};
