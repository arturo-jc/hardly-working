import Database from 'better-sqlite3';
import { mkdirSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = resolve(__dirname, '..', 'data', 'activity.sqlite');

mkdirSync(dirname(DB_PATH), { recursive: true });

// One-time wipe: the projects rework is a hard schema reset. Drop the existing
// DB on boot so the new schema starts clean. Remove this `unlinkSync` line in a
// follow-up commit once everyone has run the rewritten server at least once.
try {
  unlinkSync(DB_PATH);
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
}
// Also remove the WAL/SHM sidecar files so SQLite doesn't try to recover
// the old DB on the first open after the wipe.
for (const sidecar of [`${DB_PATH}-wal`, `${DB_PATH}-shm`]) {
  try {
    unlinkSync(sidecar);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
}

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    last_updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS directories (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    path       TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS repos (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    path            TEXT NOT NULL UNIQUE,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    sync_cursor     TEXT,
    last_synced_at  TEXT
  );

  CREATE TABLE IF NOT EXISTS browser_profiles (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    path            TEXT NOT NULL UNIQUE,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    sync_cursor     TEXT,
    last_synced_at  TEXT
  );

  CREATE TABLE IF NOT EXISTS project_directories (
    project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    directory_id INTEGER NOT NULL REFERENCES directories(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, directory_id)
  );
  CREATE INDEX IF NOT EXISTS idx_project_directories_directory ON project_directories(directory_id);

  CREATE TABLE IF NOT EXISTS project_repos (
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    repo_id    INTEGER NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, repo_id)
  );
  CREATE INDEX IF NOT EXISTS idx_project_repos_repo ON project_repos(repo_id);

  CREATE TABLE IF NOT EXISTS project_browser_profiles (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id         INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    browser_profile_id INTEGER NOT NULL REFERENCES browser_profiles(id) ON DELETE CASCADE,
    UNIQUE (project_id, browser_profile_id)
  );
  CREATE INDEX IF NOT EXISTS idx_project_browser_profiles_profile
    ON project_browser_profiles(browser_profile_id);

  CREATE TABLE IF NOT EXISTS url_rules (
    id                         INTEGER PRIMARY KEY AUTOINCREMENT,
    project_browser_profile_id INTEGER NOT NULL
                               REFERENCES project_browser_profiles(id) ON DELETE CASCADE,
    pattern                    TEXT NOT NULL,
    match_type                 TEXT NOT NULL
                               CHECK(match_type IN ('exact','prefix','contains','regex','domain')),
    created_at                 TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_url_rules_pbp ON url_rules(project_browser_profile_id);

  CREATE TABLE IF NOT EXISTS file_changes (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    change_type  TEXT NOT NULL CHECK(change_type IN ('create','modify','delete')),
    time         TEXT NOT NULL,
    filename     TEXT NOT NULL,
    filepath     TEXT NOT NULL,
    directory_id INTEGER NOT NULL REFERENCES directories(id) ON DELETE CASCADE,
    extra        TEXT NOT NULL DEFAULT '{}',
    created_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_file_changes_time ON file_changes(time);
  CREATE INDEX IF NOT EXISTS idx_file_changes_directory ON file_changes(directory_id);

  CREATE TABLE IF NOT EXISTS website_visits (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    name               TEXT,
    url                TEXT NOT NULL,
    time               TEXT NOT NULL,
    browser_profile_id INTEGER NOT NULL REFERENCES browser_profiles(id) ON DELETE CASCADE,
    extra              TEXT NOT NULL DEFAULT '{}',
    created_at         TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_website_visits_time ON website_visits(time);
  CREATE INDEX IF NOT EXISTS idx_website_visits_profile ON website_visits(browser_profile_id);
  CREATE UNIQUE INDEX IF NOT EXISTS uq_website_visits
    ON website_visits(browser_profile_id, url, time);

  CREATE TABLE IF NOT EXISTS commits (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    hash        TEXT NOT NULL,
    message     TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    time        TEXT NOT NULL,
    repo_id     INTEGER NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
    extra       TEXT NOT NULL DEFAULT '{}',
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_commits_time ON commits(time);
  CREATE INDEX IF NOT EXISTS idx_commits_repo ON commits(repo_id);
  CREATE UNIQUE INDEX IF NOT EXISTS uq_commits_hash ON commits(repo_id, hash);

  CREATE TABLE IF NOT EXISTS project_file_changes (
    project_id     INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    file_change_id INTEGER NOT NULL REFERENCES file_changes(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, file_change_id)
  );
  CREATE INDEX IF NOT EXISTS idx_pfc_file_change ON project_file_changes(file_change_id);

  CREATE TABLE IF NOT EXISTS project_website_visits (
    project_id       INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    website_visit_id INTEGER NOT NULL REFERENCES website_visits(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, website_visit_id)
  );
  CREATE INDEX IF NOT EXISTS idx_pwv_visit ON project_website_visits(website_visit_id);

  CREATE TABLE IF NOT EXISTS project_commits (
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    commit_id  INTEGER NOT NULL REFERENCES commits(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, commit_id)
  );
  CREATE INDEX IF NOT EXISTS idx_pc_commit ON project_commits(commit_id);
`);

export type ProjectRow = {
  id: number;
  name: string;
  created_at: string;
  last_updated_at: string;
};

export type DirectoryRow = {
  id: number;
  path: string;
  created_at: string;
};

export type RepoRow = {
  id: number;
  path: string;
  created_at: string;
  sync_cursor: string | null;
  last_synced_at: string | null;
};

export type BrowserProfileRow = {
  id: number;
  name: string;
  path: string;
  created_at: string;
  sync_cursor: string | null;
  last_synced_at: string | null;
};

export type ProjectBrowserProfileRow = {
  id: number;
  project_id: number;
  browser_profile_id: number;
};

export type UrlRuleRow = {
  id: number;
  project_browser_profile_id: number;
  pattern: string;
  match_type: 'exact' | 'prefix' | 'contains' | 'regex' | 'domain';
  created_at: string;
};

export type FileChangeRow = {
  id: number;
  change_type: 'create' | 'modify' | 'delete';
  time: string;
  filename: string;
  filepath: string;
  directory_id: number;
  extra: string;
  created_at: string;
};

export type WebsiteVisitRow = {
  id: number;
  name: string | null;
  url: string;
  time: string;
  browser_profile_id: number;
  extra: string;
  created_at: string;
};

export type CommitRow = {
  id: number;
  hash: string;
  message: string;
  description: string;
  time: string;
  repo_id: number;
  extra: string;
  created_at: string;
};
