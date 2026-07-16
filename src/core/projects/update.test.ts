import { getTableName } from 'drizzle-orm';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  browserProfiles,
  directories,
  projectBrowserProfiles,
  projectDirectories,
  projectRepos,
  projects,
  repos,
  urlRules,
} from '../db/schema';
import type { UpdateProjectPatch } from '../../shared/types/project';

type DirectoryRow = { id: number; path: string };
type RepoRow = { id: number; path: string; syncCursor: string | null };
type ProfileLink = { id: number; projectId: number; browserProfileId: number };
type RuleRow = { projectBrowserProfileId: number; pattern: string; matchType: string };

const state = vi.hoisted(() => ({
  project: {
    id: 1,
    idleTimeoutSeconds: 900,
    trailingDurationSeconds: 120,
    hourlyRateCents: null as number | null,
  },
  directories: [] as DirectoryRow[],
  directoryLinks: [] as { projectId: number; directoryId: number }[],
  repos: [] as RepoRow[],
  repoLinks: [] as { projectId: number; repoId: number }[],
  profileIds: [10, 11] as number[],
  profileLinks: [] as ProfileLink[],
  rules: [] as RuleRow[],
  deletedTables: [] as string[],
  updates: [] as { table: string; values: Record<string, unknown> }[],
  nextDirectoryId: 100,
  nextRepoId: 200,
  nextProfileLinkId: 300,
  validDirectories: new Set<string>(),
  gitRoots: new Map<string, string | null>(),
  invalidate: vi.fn(),
}));

const dialect = new SQLiteSyncDialect();

function params(condition: unknown): unknown[] {
  return condition ? dialect.sqlToQuery(condition as never).params : [];
}

function query(table: unknown) {
  let condition: unknown;
  const q = {
    innerJoin: vi.fn(() => q),
    where: vi.fn((value: unknown) => {
      condition = value;
      return q;
    }),
    all: vi.fn(() => {
      if (table === directories) {
        const linked = new Set(state.directoryLinks.map((row) => row.directoryId));
        return state.directories.filter((row) => linked.has(row.id));
      }
      if (table === repos) {
        const linked = new Set(state.repoLinks.map((row) => row.repoId));
        return state.repos.filter((row) => linked.has(row.id));
      }
      if (table === projectBrowserProfiles) return [...state.profileLinks];
      if (table === urlRules) {
        const [linkId] = params(condition);
        return state.rules
          .filter((row) => row.projectBrowserProfileId === linkId)
          .map(({ pattern, matchType }) => ({ pattern, matchType }));
      }
      return [];
    }),
    get: vi.fn(() => {
      const [idOrPath] = params(condition);
      if (table === projects) return idOrPath === state.project.id ? state.project : undefined;
      if (table === browserProfiles) {
        return state.profileIds.includes(idOrPath as number) ? { id: idOrPath } : undefined;
      }
      if (table === directories) return state.directories.find((row) => row.path === idOrPath);
      if (table === repos) return state.repos.find((row) => row.path === idOrPath);
      return undefined;
    }),
  };
  return q;
}

const tx = vi.hoisted(() => ({
  select: vi.fn(() => {
    const q: Record<string, unknown> = {};
    q.from = vi.fn((table: unknown) => query(table));
    return q;
  }),
  insert: vi.fn((table: unknown) => {
    let value: Record<string, unknown>;
    const q: Record<string, unknown> = {};
    q.values = vi.fn((next: Record<string, unknown>) => {
      value = next;
      return q;
    });
    q.onConflictDoNothing = vi.fn(() => {
      if (table === directories && !state.directories.some((r) => r.path === value.path))
        state.directories.push({ id: state.nextDirectoryId++, path: value.path as string });
      if (table === repos && !state.repos.some((r) => r.path === value.path))
        state.repos.push({ id: state.nextRepoId++, path: value.path as string, syncCursor: null });
      if (table === projectDirectories && !state.directoryLinks.some((r) => r.projectId === value.projectId && r.directoryId === value.directoryId))
        state.directoryLinks.push(value as { projectId: number; directoryId: number });
      if (table === projectRepos && !state.repoLinks.some((r) => r.projectId === value.projectId && r.repoId === value.repoId))
        state.repoLinks.push(value as { projectId: number; repoId: number });
      return q;
    });
    q.returning = vi.fn(() => q);
    q.get = vi.fn(() => {
      if (table !== projectBrowserProfiles) return undefined;
      const row = { id: state.nextProfileLinkId++, projectId: value.projectId as number, browserProfileId: value.browserProfileId as number };
      state.profileLinks.push(row);
      return { id: row.id };
    });
    q.run = vi.fn(() => {
      if (table === urlRules) state.rules.push(value as RuleRow);
    });
    return q;
  }),
  delete: vi.fn((table: unknown) => {
    let condition: unknown;
    const q = {
      where: vi.fn((value: unknown) => {
        condition = value;
        return q;
      }),
      run: vi.fn(() => {
        state.deletedTables.push(getTableName(table as never));
        const values = params(condition);
        if (table === projectDirectories) state.directoryLinks = state.directoryLinks.filter((r) => !(r.projectId === values[0] && r.directoryId === values[1]));
        if (table === projectRepos) state.repoLinks = state.repoLinks.filter((r) => !(r.projectId === values[0] && r.repoId === values[1]));
        if (table === projectBrowserProfiles) state.profileLinks = state.profileLinks.filter((r) => r.id !== values[0]);
        if (table === urlRules) state.rules = state.rules.filter((r) => r.projectBrowserProfileId !== values[0]);
      }),
    };
    return q;
  }),
  update: vi.fn((table: unknown) => {
    const q: Record<string, unknown> = {};
    q.set = vi.fn((values: Record<string, unknown>) => {
      state.updates.push({ table: getTableName(table as never), values });
      if (table === projects) Object.assign(state.project, values);
      return q;
    });
    q.where = vi.fn(() => q);
    q.run = vi.fn();
    return q;
  }),
}));

const db = vi.hoisted(() => ({
  select: tx.select,
  transaction: vi.fn((fn: (value: typeof tx) => unknown) => fn(tx)),
}));

vi.mock('node:fs', () => ({
  statSync: (path: string) => ({ isDirectory: () => state.validDirectories.has(path) }),
  existsSync: (path: string) => path.endsWith('/.git') && state.validDirectories.has(path.slice(0, -5)),
}));
vi.mock('../db/client', () => ({ db }));
vi.mock('../events/checkpoints', () => ({
  MAX_IDLE_TIMEOUT_SECONDS: 86_400,
  invalidateProjectCheckpoints: state.invalidate,
}));
vi.mock('../ingest/git/root-resolver', () => ({
  resolveGitRoot: (path: string) => state.gitRoots.get(path) ?? null,
}));
vi.mock('./query', () => ({
  assertProjectExists: (id: number) => {
    if (id !== state.project.id) throw new Error('project not found');
  },
}));

import { updateProject } from './update';

function patch(value: unknown): UpdateProjectPatch {
  return value as UpdateProjectPatch;
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(state.project, {
    id: 1,
    idleTimeoutSeconds: 900,
    trailingDurationSeconds: 120,
    hourlyRateCents: null,
  });
  state.directories = [];
  state.directoryLinks = [];
  state.repos = [];
  state.repoLinks = [];
  state.profileIds = [10, 11];
  state.profileLinks = [];
  state.rules = [];
  state.deletedTables = [];
  state.updates = [];
  state.nextDirectoryId = 100;
  state.nextRepoId = 200;
  state.nextProfileLinkId = 300;
  state.validDirectories = new Set(['/work/a', '/work/b', '/work/repo']);
  state.gitRoots = new Map();
});

describe('project configuration validation', () => {
  it.each([
    [patch({ idleTimeoutSeconds: 59 }), 'idleTimeoutSeconds'],
    [patch({ idleTimeoutSeconds: 90, trailingDurationSeconds: 91 }), 'must not exceed'],
    [patch({ trailingDurationSeconds: -1 }), 'non-negative integer'],
    [patch({ hourlyRateCents: 1.5 }), 'hourlyRateCents'],
    [patch({ paths: ['/missing'] }), 'not a directory'],
    [patch({ paths: ['/work/a', ' /work/a '] }), 'duplicate path'],
    [patch({ browserProfiles: [{ browserProfileId: 99, rules: [] }] }), 'browser profile not found'],
    [patch({ browserProfiles: [{ browserProfileId: 10, rules: [{ pattern: '', matchType: 'prefix' }] }] }), 'non-empty string'],
    [patch({ browserProfiles: [{ browserProfileId: 10, rules: [{ pattern: 'x', matchType: 'nope' }] }] }), 'rule matchType'],
  ])('rejects invalid configuration %#', (value, message) => {
    expect(() => updateProject(1, value)).toThrow(message);
    expect(db.transaction).not.toHaveBeenCalled();
  });
});

describe('project source reconciliation', () => {
  it('adds and removes directory/repo junctions without deleting canonical rows or changing cursors', () => {
    state.directories = [{ id: 1, path: '/work/a' }];
    state.directoryLinks = [{ projectId: 1, directoryId: 1 }];
    state.repos = [{ id: 2, path: '/work/repo', syncCursor: 'keep-me' }];
    state.repoLinks = [{ projectId: 1, repoId: 2 }];

    const result = updateProject(1, { paths: ['/work/b'] });

    expect(result).toEqual({ directoriesChanged: true, reposChanged: true, browserProfilesChanged: false });
    expect(state.directoryLinks).toEqual([{ projectId: 1, directoryId: 100 }]);
    expect(state.repoLinks).toEqual([]);
    expect(state.directories).toContainEqual({ id: 1, path: '/work/a' });
    expect(state.repos).toContainEqual({ id: 2, path: '/work/repo', syncCursor: 'keep-me' });
    expect(state.deletedTables).toEqual(expect.arrayContaining(['project_directories', 'project_repos']));
    expect(state.deletedTables).not.toEqual(expect.arrayContaining(['directories', 'repos', 'file_changes', 'commits']));
    expect(state.updates.flatMap((entry) => Object.keys(entry.values))).not.toContain('syncCursor');
  });

  it('deduplicates multiple watched directories resolving to the same Git root', () => {
    state.gitRoots.set('/work/a', '/work/repo');
    state.gitRoots.set('/work/b', '/work/repo');

    const result = updateProject(1, { paths: ['/work/a', '/work/b'] });

    expect(result.reposChanged).toBe(true);
    expect(state.repos).toEqual([{ id: 200, path: '/work/repo', syncCursor: null }]);
    expect(state.repoLinks).toEqual([{ projectId: 1, repoId: 200 }]);
  });
});

describe('browser configuration reconciliation', () => {
  beforeEach(() => {
    state.profileLinks = [{ id: 20, projectId: 1, browserProfileId: 10 }];
    state.rules = [
      { projectBrowserProfileId: 20, pattern: 'example.com', matchType: 'domain' },
      { projectBrowserProfileId: 20, pattern: '/docs', matchType: 'contains' },
    ];
  });

  it('invalidates for URL-rule-only edits without reporting a watcher source-set change', () => {
    const result = updateProject(1, { browserProfiles: [{ browserProfileId: 10, rules: [{ pattern: 'new.example', matchType: 'domain' }] }] });

    expect(result.browserProfilesChanged).toBe(false);
    expect(state.invalidate).toHaveBeenCalledWith(1, tx);
  });

  it('reports profile link and unlink as watcher-relevant changes', () => {
    expect(updateProject(1, { browserProfiles: [] }).browserProfilesChanged).toBe(true);

    state.profileLinks = [];
    state.rules = [];
    expect(updateProject(1, { browserProfiles: [{ browserProfileId: 11, rules: [] }] }).browserProfilesChanged).toBe(true);
  });

  it('fingerprints rules without regard to order or surrounding pattern whitespace', () => {
    const result = updateProject(1, { browserProfiles: [{ browserProfileId: 10, rules: [
      { pattern: ' /docs ', matchType: 'contains' },
      { pattern: 'example.com', matchType: 'domain' },
    ] }] });

    expect(result.browserProfilesChanged).toBe(false);
    expect(state.invalidate).not.toHaveBeenCalled();
  });
});

it('does not invalidate checkpoints when derivation parameters are unchanged', () => {
  updateProject(1, { idleTimeoutSeconds: 900, trailingDurationSeconds: 120, hourlyRateCents: 5000 });

  expect(state.invalidate).not.toHaveBeenCalled();
});
