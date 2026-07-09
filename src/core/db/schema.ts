import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const NOW_DEFAULT = sql`(datetime('now'))`;

export const projects = sqliteTable(
  'projects',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    createdAt: text('created_at').notNull().default(NOW_DEFAULT),
    lastUpdatedAt: text('last_updated_at').notNull().default(NOW_DEFAULT),
    idleTimeoutSeconds: integer('idle_timeout_seconds').notNull().default(900),
    trailingDurationSeconds: integer('trailing_duration_seconds').notNull().default(120),
    hourlyRateCents: integer('hourly_rate_cents'),
    currencyCode: text('currency_code').notNull().default('USD'),
  },
  (t) => [
    // The activity-period resolver coalesces light events into minute buckets;
    // that is only exact while the idle timeout spans at least one bucket.
    check('projects_idle_timeout_check', sql`${t.idleTimeoutSeconds} >= 60`),
  ],
);

export const directories = sqliteTable('directories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  path: text('path').notNull().unique(),
  createdAt: text('created_at').notNull().default(NOW_DEFAULT),
});

export const repos = sqliteTable('repos', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  path: text('path').notNull().unique(),
  createdAt: text('created_at').notNull().default(NOW_DEFAULT),
  syncCursor: text('sync_cursor'),
  lastSyncedAt: text('last_synced_at'),
});

export const browserProfiles = sqliteTable('browser_profiles', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  path: text('path').notNull().unique(),
  createdAt: text('created_at').notNull().default(NOW_DEFAULT),
  syncCursor: text('sync_cursor'),
  lastSyncedAt: text('last_synced_at'),
});

export const projectDirectories = sqliteTable(
  'project_directories',
  {
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    directoryId: integer('directory_id')
      .notNull()
      .references(() => directories.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.directoryId] }),
    index('idx_project_directories_directory').on(t.directoryId),
  ],
);

export const projectRepos = sqliteTable(
  'project_repos',
  {
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    repoId: integer('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.repoId] }),
    index('idx_project_repos_repo').on(t.repoId),
  ],
);

export const projectBrowserProfiles = sqliteTable(
  'project_browser_profiles',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    browserProfileId: integer('browser_profile_id')
      .notNull()
      .references(() => browserProfiles.id, { onDelete: 'cascade' }),
  },
  (t) => [
    uniqueIndex('uq_project_browser_profiles_pair').on(t.projectId, t.browserProfileId),
    index('idx_project_browser_profiles_profile').on(t.browserProfileId),
  ],
);

export const urlMatchTypes = ['exact', 'prefix', 'contains', 'regex', 'domain'] as const;
export type UrlMatchType = (typeof urlMatchTypes)[number];

export const urlRules = sqliteTable(
  'url_rules',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    projectBrowserProfileId: integer('project_browser_profile_id')
      .notNull()
      .references(() => projectBrowserProfiles.id, { onDelete: 'cascade' }),
    pattern: text('pattern').notNull(),
    matchType: text('match_type', { enum: urlMatchTypes }).notNull(),
    createdAt: text('created_at').notNull().default(NOW_DEFAULT),
  },
  (t) => [
    index('idx_url_rules_pbp').on(t.projectBrowserProfileId),
    check(
      'url_rules_match_type_check',
      sql`${t.matchType} IN ('exact','prefix','contains','regex','domain')`,
    ),
  ],
);

export const fileChangeTypes = ['create', 'modify', 'delete'] as const;
export type FileChangeType = (typeof fileChangeTypes)[number];

export const fileChanges = sqliteTable(
  'file_changes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    changeType: text('change_type', { enum: fileChangeTypes }).notNull(),
    time: text('time').notNull(),
    filename: text('filename').notNull(),
    filepath: text('filepath').notNull(),
    filepathNorm: text('filepath_norm').notNull(),
    directoryId: integer('directory_id')
      .notNull()
      .references(() => directories.id, { onDelete: 'cascade' }),
    extra: text('extra').notNull().default('{}'),
    createdAt: text('created_at').notNull().default(NOW_DEFAULT),
  },
  (t) => [
    index('idx_file_changes_time').on(t.time),
    index('idx_file_changes_directory').on(t.directoryId),
    check(
      'file_changes_change_type_check',
      sql`${t.changeType} IN ('create','modify','delete')`,
    ),
  ],
);

export const websiteVisits = sqliteTable(
  'website_visits',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name'),
    url: text('url').notNull(),
    time: text('time').notNull(),
    browserProfileId: integer('browser_profile_id')
      .notNull()
      .references(() => browserProfiles.id, { onDelete: 'cascade' }),
    extra: text('extra').notNull().default('{}'),
    createdAt: text('created_at').notNull().default(NOW_DEFAULT),
  },
  (t) => [
    index('idx_website_visits_time').on(t.time),
    index('idx_website_visits_profile').on(t.browserProfileId),
    uniqueIndex('uq_website_visits').on(t.browserProfileId, t.url, t.time),
  ],
);

export const commits = sqliteTable(
  'commits',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    hash: text('hash').notNull(),
    message: text('message').notNull(),
    description: text('description').notNull().default(''),
    time: text('time').notNull(),
    repoId: integer('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    extra: text('extra').notNull().default('{}'),
    createdAt: text('created_at').notNull().default(NOW_DEFAULT),
  },
  (t) => [
    index('idx_commits_time').on(t.time),
    index('idx_commits_repo').on(t.repoId),
    uniqueIndex('uq_commits_hash').on(t.repoId, t.hash),
  ],
);

export const projectFileChanges = sqliteTable(
  'project_file_changes',
  {
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    fileChangeId: integer('file_change_id')
      .notNull()
      .references(() => fileChanges.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.fileChangeId] }),
    index('idx_pfc_file_change').on(t.fileChangeId),
  ],
);

export const projectWebsiteVisits = sqliteTable(
  'project_website_visits',
  {
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    websiteVisitId: integer('website_visit_id')
      .notNull()
      .references(() => websiteVisits.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.websiteVisitId] }),
    index('idx_pwv_visit').on(t.websiteVisitId),
  ],
);

export const projectCommits = sqliteTable(
  'project_commits',
  {
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    commitId: integer('commit_id')
      .notNull()
      .references(() => commits.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.commitId] }),
    index('idx_pc_commit').on(t.commitId),
  ],
);

// Derived cache of activity-period totals for closed local calendar months.
// Events remain the source of truth — deleting rows here is always safe; they
// are recomputed lazily on the next lifetime-total read. `month` is the local
// 'YYYY-MM' label in `timezone`; rows whose timezone differs from the current
// system zone are treated as stale (month boundaries moved) and purged on read.
export const activityCheckpoints = sqliteTable(
  'activity_checkpoints',
  {
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    month: text('month').notNull(),
    timezone: text('timezone').notNull(),
    totalSeconds: real('total_seconds').notNull(),
    computedAt: text('computed_at').notNull().default(NOW_DEFAULT),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.month] })],
);

export type Project = typeof projects.$inferSelect;
export type Directory = typeof directories.$inferSelect;
export type Repo = typeof repos.$inferSelect;
export type BrowserProfile = typeof browserProfiles.$inferSelect;
export type ProjectBrowserProfile = typeof projectBrowserProfiles.$inferSelect;
export type UrlRule = typeof urlRules.$inferSelect;
export type FileChange = typeof fileChanges.$inferSelect;
export type WebsiteVisit = typeof websiteVisits.$inferSelect;
export type Commit = typeof commits.$inferSelect;
