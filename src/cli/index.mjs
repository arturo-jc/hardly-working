#!/usr/bin/env node
import { createClient } from '@libsql/client';
import { Command } from 'commander';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';

const APP_NAME = 'hardly-working';
const READONLY_FIRST_KEYWORDS = new Set(['select', 'pragma', 'explain']);

function userDataDir() {
  const p = platform();
  if (p === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', APP_NAME);
  }
  if (p === 'win32') {
    const appData = process.env.APPDATA;
    if (!appData) throw new Error('APPDATA env var not set');
    return join(appData, APP_NAME);
  }
  const xdg = process.env.XDG_CONFIG_HOME;
  return join(xdg || join(homedir(), '.config'), APP_NAME);
}

const DB_PATH = join(userDataDir(), 'data', 'activity.sqlite');
const client = createClient({ url: `file:${DB_PATH}` });
let writeMode = false;
let connectionConfigured = false;

function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function firstSqlKeyword(sql) {
  const withoutComments = sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--.*$/gm, ' ')
    .trim();
  return withoutComments.match(/^([a-z]+)/i)?.[1]?.toLowerCase() ?? null;
}

function assertReadonlySql(sql, write) {
  if (write) return;
  const keyword = firstSqlKeyword(sql);
  if (!keyword || !READONLY_FIRST_KEYWORDS.has(keyword)) {
    throw new Error('Refusing to run non-read SQL without --write');
  }
}

function parseJsonOption(value, fallback) {
  if (value === undefined) return fallback;
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new Error(`Invalid JSON option: ${error.message}`);
  }
}

async function readJsonOrFile(value, fallback) {
  if (value === undefined) return fallback;
  const trimmed = value.trim();
  const source =
    trimmed.startsWith('{') || trimmed.startsWith('[')
      ? trimmed
      : await readFile(trimmed, 'utf8');
  try {
    return JSON.parse(source);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error.message}`);
  }
}

async function execute(sql, args) {
  if (!connectionConfigured) {
    await client.execute(`PRAGMA query_only = ${writeMode ? 'OFF' : 'ON'}`);
    connectionConfigured = true;
  }
  const result = await client.execute({ sql, args });
  return result.rows;
}

async function getOne(sql, args) {
  const rows = await execute(sql, args);
  return rows[0] ?? null;
}

async function tableNames() {
  const rows = await execute(
    `SELECT name
       FROM sqlite_schema
      WHERE type = 'table'
        AND name NOT LIKE 'sqlite_%'
      ORDER BY name`,
  );
  return rows.map((r) => String(r.name));
}

async function countTable(table) {
  const row = await getOne(`SELECT COUNT(*) AS count FROM "${table}"`);
  return Number(row?.count ?? 0);
}

async function projectSnapshot(projectId) {
  const project = await getOne(
    `SELECT id, name, created_at AS createdAt, last_updated_at AS lastUpdatedAt,
            idle_timeout_seconds AS idleTimeoutSeconds,
            trailing_duration_seconds AS trailingDurationSeconds,
            hourly_rate_cents AS hourlyRateCents,
            currency_code AS currencyCode
       FROM projects
      WHERE id = ?`,
    [projectId],
  );
  if (!project) throw new Error(`Project ${projectId} not found`);

  const directories = await execute(
    `SELECT d.id, d.path, d.created_at AS createdAt
       FROM directories d
       JOIN project_directories pd ON pd.directory_id = d.id
      WHERE pd.project_id = ?
      ORDER BY d.path`,
    [projectId],
  );

  const repos = await execute(
    `SELECT r.id, r.path, r.created_at AS createdAt,
            r.sync_cursor AS syncCursor, r.last_synced_at AS lastSyncedAt
       FROM repos r
       JOIN project_repos pr ON pr.repo_id = r.id
      WHERE pr.project_id = ?
      ORDER BY r.path`,
    [projectId],
  );

  const browserProfiles = await execute(
    `SELECT pbp.id AS projectBrowserProfileId,
            bp.id, bp.name, bp.path, bp.created_at AS createdAt,
            bp.sync_cursor AS syncCursor, bp.last_synced_at AS lastSyncedAt
       FROM project_browser_profiles pbp
       JOIN browser_profiles bp ON bp.id = pbp.browser_profile_id
      WHERE pbp.project_id = ?
      ORDER BY bp.name`,
    [projectId],
  );

  const profileIds = browserProfiles.map((p) => Number(p.projectBrowserProfileId));
  const urlRules =
    profileIds.length === 0
      ? []
      : await execute(
          `SELECT id, project_browser_profile_id AS projectBrowserProfileId,
                  pattern, match_type AS matchType, created_at AS createdAt
             FROM url_rules
            WHERE project_browser_profile_id IN (${profileIds.map(() => '?').join(',')})
            ORDER BY project_browser_profile_id, created_at`,
          profileIds,
        );

  const eventCounts = await getOne(
    `SELECT
       (SELECT COUNT(*) FROM project_file_changes WHERE project_id = ?) AS fileChanges,
       (SELECT COUNT(*) FROM project_website_visits WHERE project_id = ?) AS websiteVisits,
       (SELECT COUNT(*) FROM project_commits WHERE project_id = ?) AS commits`,
    [projectId, projectId, projectId],
  );

  return {
    ...project,
    directories,
    repos,
    browserProfiles: browserProfiles.map((profile) => ({
      ...profile,
      urlRules: urlRules.filter(
        (rule) => rule.projectBrowserProfileId === profile.projectBrowserProfileId,
      ),
    })),
    eventCounts: eventCounts ?? {},
  };
}

function buildEventsQuery(projectId, filters) {
  const kinds = new Set(filters.kinds ?? ['file_change', 'website_visit', 'commit']);
  const params = [];
  const parts = [];

  const page = Math.max(1, Number.parseInt(String(filters.page ?? '1'), 10) || 1);
  const pageSize = Math.min(
    500,
    Math.max(1, Number.parseInt(String(filters.pageSize ?? '50'), 10) || 50),
  );

  function addTimeWhere(alias, where) {
    if (filters.start) {
      where.push(`${alias}.time >= ?`);
      params.push(filters.start);
    }
    if (filters.end) {
      where.push(`${alias}.time <= ?`);
      params.push(filters.end);
    }
  }

  if (kinds.has('file_change')) {
    const where = ['pfc.project_id = ?'];
    params.push(projectId);
    addTimeWhere('fc', where);
    parts.push(
      `SELECT fc.id AS id, 'file_change' AS kind, fc.time AS time,
              fc.change_type AS changeType, fc.filename AS filename,
              fc.filepath AS filepath, d.path AS directory,
              fc.directory_id AS directoryId,
              NULL AS name, NULL AS url, NULL AS browserProfile,
              NULL AS browserProfileId, NULL AS hash, NULL AS message,
              NULL AS description, NULL AS repo, NULL AS repoId,
              json(fc.extra) AS extra
         FROM project_file_changes pfc
         JOIN file_changes fc ON fc.id = pfc.file_change_id
         JOIN directories d ON d.id = fc.directory_id
        WHERE ${where.join(' AND ')}`,
    );
  }

  if (kinds.has('website_visit')) {
    const where = ['pwv.project_id = ?'];
    params.push(projectId);
    addTimeWhere('wv', where);
    parts.push(
      `SELECT wv.id AS id, 'website_visit' AS kind, wv.time AS time,
              NULL AS changeType, NULL AS filename, NULL AS filepath,
              NULL AS directory, NULL AS directoryId,
              wv.name AS name, wv.url AS url, bp.name AS browserProfile,
              wv.browser_profile_id AS browserProfileId,
              NULL AS hash, NULL AS message, NULL AS description,
              NULL AS repo, NULL AS repoId, json(wv.extra) AS extra
         FROM project_website_visits pwv
         JOIN website_visits wv ON wv.id = pwv.website_visit_id
         JOIN browser_profiles bp ON bp.id = wv.browser_profile_id
        WHERE ${where.join(' AND ')}`,
    );
  }

  if (kinds.has('commit')) {
    const where = ['pc.project_id = ?'];
    params.push(projectId);
    addTimeWhere('c', where);
    parts.push(
      `SELECT c.id AS id, 'commit' AS kind, c.time AS time,
              NULL AS changeType, NULL AS filename, NULL AS filepath,
              NULL AS directory, NULL AS directoryId,
              NULL AS name, NULL AS url, NULL AS browserProfile,
              NULL AS browserProfileId,
              c.hash AS hash, c.message AS message, c.description AS description,
              r.path AS repo, c.repo_id AS repoId, json(c.extra) AS extra
         FROM project_commits pc
         JOIN commits c ON c.id = pc.commit_id
         JOIN repos r ON r.id = c.repo_id
        WHERE ${where.join(' AND ')}`,
    );
  }

  const querySql =
    parts.length === 0
      ? `SELECT NULL AS id, NULL AS kind, NULL AS time WHERE 0`
      : parts.join(' UNION ALL ');

  return {
    countSql: `SELECT COUNT(*) AS count FROM (${querySql})`,
    dataSql: `${querySql} ORDER BY time DESC LIMIT ? OFFSET ?`,
    params,
    page,
    pageSize,
  };
}

function parseJsonFields(row) {
  if (typeof row.extra !== 'string') return row;
  try {
    return { ...row, extra: JSON.parse(row.extra) };
  } catch {
    return row;
  }
}

async function integrityReport() {
  const quickCheck = await execute('PRAGMA quick_check');
  const foreignKeyCheck = await execute('PRAGMA foreign_key_check');
  const orphanChecks = {};
  const checks = {
    projectDirectoriesMissingProject: `
      SELECT COUNT(*) AS count FROM project_directories pd
      LEFT JOIN projects p ON p.id = pd.project_id
      WHERE p.id IS NULL`,
    projectDirectoriesMissingDirectory: `
      SELECT COUNT(*) AS count FROM project_directories pd
      LEFT JOIN directories d ON d.id = pd.directory_id
      WHERE d.id IS NULL`,
    projectReposMissingProject: `
      SELECT COUNT(*) AS count FROM project_repos pr
      LEFT JOIN projects p ON p.id = pr.project_id
      WHERE p.id IS NULL`,
    projectReposMissingRepo: `
      SELECT COUNT(*) AS count FROM project_repos pr
      LEFT JOIN repos r ON r.id = pr.repo_id
      WHERE r.id IS NULL`,
    projectBrowserProfilesMissingProject: `
      SELECT COUNT(*) AS count FROM project_browser_profiles pbp
      LEFT JOIN projects p ON p.id = pbp.project_id
      WHERE p.id IS NULL`,
    projectBrowserProfilesMissingProfile: `
      SELECT COUNT(*) AS count FROM project_browser_profiles pbp
      LEFT JOIN browser_profiles bp ON bp.id = pbp.browser_profile_id
      WHERE bp.id IS NULL`,
    projectFileChangesMissingEvent: `
      SELECT COUNT(*) AS count FROM project_file_changes pfc
      LEFT JOIN file_changes fc ON fc.id = pfc.file_change_id
      WHERE fc.id IS NULL`,
    projectWebsiteVisitsMissingEvent: `
      SELECT COUNT(*) AS count FROM project_website_visits pwv
      LEFT JOIN website_visits wv ON wv.id = pwv.website_visit_id
      WHERE wv.id IS NULL`,
    projectCommitsMissingEvent: `
      SELECT COUNT(*) AS count FROM project_commits pc
      LEFT JOIN commits c ON c.id = pc.commit_id
      WHERE c.id IS NULL`,
  };

  for (const [name, sql] of Object.entries(checks)) {
    const row = await getOne(sql);
    orphanChecks[name] = Number(row?.count ?? 0);
  }

  const unattributed = await getOne(
    `SELECT
       (SELECT COUNT(*) FROM file_changes fc
         LEFT JOIN project_file_changes pfc ON pfc.file_change_id = fc.id
        WHERE pfc.file_change_id IS NULL) AS fileChanges,
       (SELECT COUNT(*) FROM website_visits wv
         LEFT JOIN project_website_visits pwv ON pwv.website_visit_id = wv.id
        WHERE pwv.website_visit_id IS NULL) AS websiteVisits,
       (SELECT COUNT(*) FROM commits c
         LEFT JOIN project_commits pc ON pc.commit_id = c.id
        WHERE pc.commit_id IS NULL) AS commits`,
  );

  const sourceCursors = await getOne(
    `SELECT
       (SELECT COUNT(*) FROM repos WHERE sync_cursor IS NOT NULL) AS reposWithCursor,
       (SELECT COUNT(*) FROM repos WHERE last_synced_at IS NOT NULL) AS reposSynced,
       (SELECT COUNT(*) FROM browser_profiles WHERE sync_cursor IS NOT NULL) AS browserProfilesWithCursor,
       (SELECT COUNT(*) FROM browser_profiles WHERE last_synced_at IS NOT NULL) AS browserProfilesSynced`,
  );

  return {
    ok:
      quickCheck.length === 1 &&
      quickCheck[0]?.quick_check === 'ok' &&
      foreignKeyCheck.length === 0 &&
      Object.values(orphanChecks).every((count) => count === 0),
    quickCheck,
    foreignKeyCheck,
    orphanChecks,
    unattributed,
    sourceCursors,
  };
}

const program = new Command();

program.name('hw').description('Diagnostics CLI for hardly-working local data');

const db = program.command('db').description('Inspect the local activity database');

db.command('path')
  .description('Print the SQLite database path')
  .action(() => {
    printJson({ path: DB_PATH, exists: existsSync(DB_PATH) });
  });

db.command('tables')
  .description('List user tables and columns')
  .action(async () => {
    const names = await tableNames();
    const tables = await Promise.all(
      names.map(async (name) => ({
        name,
        columns: await execute(`PRAGMA table_info("${name}")`),
        indexes: await execute(`PRAGMA index_list("${name}")`),
      })),
    );
    printJson({ tables });
  });

db.command('query <sql>')
  .description('Run SQL against the local DB; read-only statements are allowed by default')
  .option('-p, --params <json>', 'JSON array or object of SQL parameters')
  .option('--write', 'Allow non-read SQL')
  .action(async (sql, options) => {
    writeMode = !!options.write;
    assertReadonlySql(sql, writeMode);
    const args = parseJsonOption(options.params, undefined);
    const rows = await execute(sql, args);
    printJson({ rows, rowCount: rows.length });
  });

db.command('counts')
  .description('Count rows in all user tables')
  .action(async () => {
    const names = await tableNames();
    const counts = {};
    for (const name of names) {
      counts[name] = await countTable(name);
    }
    printJson({ counts });
  });

db.command('project <projectId>')
  .description('Show a project snapshot with linked sources and event counts')
  .action(async (projectId) => {
    printJson(await projectSnapshot(Number(projectId)));
  });

db.command('events <projectId>')
  .description('Show attributed project events')
  .option('-f, --filters <json-or-file>', 'JSON object or path to JSON filters')
  .option('--kinds <list>', 'Comma-separated event kinds')
  .option('--start <iso>', 'Inclusive start timestamp')
  .option('--end <iso>', 'Inclusive end timestamp')
  .option('--page <n>', 'Page number', '1')
  .option('--page-size <n>', 'Page size', '50')
  .action(async (projectIdRaw, options) => {
    const projectId = Number(projectIdRaw);
    const filters = await readJsonOrFile(options.filters, {});
    if (options.kinds) filters.kinds = options.kinds.split(',').map((k) => k.trim());
    if (options.start) filters.start = options.start;
    if (options.end) filters.end = options.end;
    if (options.page) filters.page = Number(options.page);
    if (options.pageSize) filters.pageSize = Number(options.pageSize);

    const query = buildEventsQuery(projectId, filters);
    const count = await getOne(query.countSql, query.params);
    const offset = (query.page - 1) * query.pageSize;
    const rows = await execute(query.dataSql, [
      ...query.params,
      query.pageSize,
      offset,
    ]);

    printJson({
      total: Number(count?.count ?? 0),
      page: query.page,
      pageSize: query.pageSize,
      rows: rows.map(parseJsonFields),
    });
  });

db.command('integrity')
  .description('Run SQLite and app-level integrity checks')
  .action(async () => {
    printJson(await integrityReport());
  });

program.parseAsync(process.argv).catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
