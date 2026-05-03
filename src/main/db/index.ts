import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { app } from 'electron';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import * as schema from './schema';

const DB_DIR = join(app.getPath('userData'), 'data');
mkdirSync(DB_DIR, { recursive: true });
const DB_PATH = join(DB_DIR, 'activity.sqlite');

export const sqlite: Database.Database = new Database(DB_PATH);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

// Bootstrap DDL — single source of truth for actual table creation, including
// the runtime CHECK constraints. `schema.ts` mirrors this for type inference.
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id                        INTEGER PRIMARY KEY AUTOINCREMENT,
    name                      TEXT NOT NULL,
    created_at                TEXT NOT NULL DEFAULT (datetime('now')),
    last_updated_at           TEXT NOT NULL DEFAULT (datetime('now')),
    idle_timeout_seconds      INTEGER NOT NULL DEFAULT 900,
    trailing_duration_seconds INTEGER NOT NULL DEFAULT 120,
    hourly_rate_cents         INTEGER,
    currency_code             TEXT NOT NULL DEFAULT 'USD'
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
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    change_type   TEXT NOT NULL CHECK(change_type IN ('create','modify','delete')),
    time          TEXT NOT NULL,
    filename      TEXT NOT NULL,
    filepath      TEXT NOT NULL,
    filepath_norm TEXT NOT NULL,
    directory_id  INTEGER NOT NULL REFERENCES directories(id) ON DELETE CASCADE,
    extra         TEXT NOT NULL DEFAULT '{}',
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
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

export const db = drizzle(sqlite, { schema });
export { schema };
