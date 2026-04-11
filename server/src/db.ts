import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = resolve(__dirname, '..', 'data', 'activity.sqlite');

mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS file_changes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    change_type TEXT NOT NULL CHECK(change_type IN ('create','modify','delete')),
    time        TEXT NOT NULL,
    filename    TEXT NOT NULL,
    filepath    TEXT NOT NULL,
    directory   TEXT NOT NULL,
    extra       TEXT NOT NULL DEFAULT '{}',
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_file_changes_time ON file_changes(time);
  CREATE INDEX IF NOT EXISTS idx_file_changes_directory ON file_changes(directory);

  CREATE TABLE IF NOT EXISTS website_visits (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    name               TEXT,
    url                TEXT NOT NULL,
    time               TEXT NOT NULL,
    browser_profile_id TEXT NOT NULL,
    extra              TEXT NOT NULL DEFAULT '{}',
    created_at         TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_website_visits_time ON website_visits(time);
  CREATE INDEX IF NOT EXISTS idx_website_visits_profile ON website_visits(browser_profile_id);
  CREATE UNIQUE INDEX IF NOT EXISTS uq_website_visits ON website_visits(browser_profile_id, url, time);

  CREATE TABLE IF NOT EXISTS commits (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    hash        TEXT NOT NULL,
    message     TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    time        TEXT NOT NULL,
    repo        TEXT NOT NULL,
    extra       TEXT NOT NULL DEFAULT '{}',
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_commits_time ON commits(time);
  CREATE INDEX IF NOT EXISTS idx_commits_repo ON commits(repo);
  CREATE UNIQUE INDEX IF NOT EXISTS uq_commits_hash ON commits(repo, hash);

  CREATE TABLE IF NOT EXISTS watcher_config (
    id          INTEGER PRIMARY KEY CHECK(id = 1),
    directories TEXT NOT NULL DEFAULT '[]'
  );
  INSERT OR IGNORE INTO watcher_config (id, directories) VALUES (1, '[]');

  CREATE TABLE IF NOT EXISTS browser_config (
    id       INTEGER PRIMARY KEY CHECK(id = 1),
    profiles TEXT NOT NULL DEFAULT '[]'
  );
  INSERT OR IGNORE INTO browser_config (id, profiles) VALUES (1, '[]');

  CREATE TABLE IF NOT EXISTS git_config (
    id    INTEGER PRIMARY KEY CHECK(id = 1),
    repos TEXT NOT NULL DEFAULT '[]'
  );
  INSERT OR IGNORE INTO git_config (id, repos) VALUES (1, '[]');
`);

// Migration: `urls` was added to browser_config after the initial schema shipped.
// SQLite has no ALTER TABLE ... ADD COLUMN IF NOT EXISTS, so check via PRAGMA.
// Must run after the CREATE/INSERT above so we can reference the pre-migration table.
{
  const cols = db
    .prepare<[], { name: string }>('PRAGMA table_info(browser_config)')
    .all();
  if (!cols.some((c) => c.name === 'urls')) {
    db.exec("ALTER TABLE browser_config ADD COLUMN urls TEXT NOT NULL DEFAULT '[]'");
  }
}

export type FileChangeRow = {
  id: number;
  change_type: 'create' | 'modify' | 'delete';
  time: string;
  filename: string;
  filepath: string;
  directory: string;
  extra: string;
  created_at: string;
};

export type WebsiteVisitRow = {
  id: number;
  name: string | null;
  url: string;
  time: string;
  browser_profile_id: string;
  extra: string;
  created_at: string;
};

export type CommitRow = {
  id: number;
  hash: string;
  message: string;
  description: string;
  time: string;
  repo: string;
  extra: string;
  created_at: string;
};

export function getWatcherDirectories(): string[] {
  const row = db
    .prepare<[], { directories: string }>('SELECT directories FROM watcher_config WHERE id = 1')
    .get();
  if (!row) return [];
  try {
    const parsed = JSON.parse(row.directories);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setWatcherDirectories(directories: string[]): void {
  db.prepare('UPDATE watcher_config SET directories = ? WHERE id = 1').run(
    JSON.stringify(directories),
  );
}

function readStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

export interface BrowserConfig {
  profiles: string[];
  urls: string[];
}

export function getBrowserConfig(): BrowserConfig {
  const row = db
    .prepare<[], { profiles: string; urls: string }>(
      'SELECT profiles, urls FROM browser_config WHERE id = 1',
    )
    .get();
  return {
    profiles: row ? readStringArray(row.profiles) : [],
    urls: row ? readStringArray(row.urls) : [],
  };
}

export function setBrowserConfig(config: BrowserConfig): void {
  db.prepare('UPDATE browser_config SET profiles = ?, urls = ? WHERE id = 1').run(
    JSON.stringify(config.profiles),
    JSON.stringify(config.urls),
  );
}

export function getGitRepos(): string[] {
  const row = db.prepare<[], { repos: string }>('SELECT repos FROM git_config WHERE id = 1').get();
  return row ? readStringArray(row.repos) : [];
}

export function setGitRepos(repos: string[]): void {
  db.prepare('UPDATE git_config SET repos = ? WHERE id = 1').run(JSON.stringify(repos));
}
