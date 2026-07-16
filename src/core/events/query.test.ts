import { getTableName } from 'drizzle-orm';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  prepared: [] as { sql: string; params: unknown[] }[],
  fileRows: [] as Record<string, unknown>[],
  websiteRows: [] as Record<string, unknown>[],
  unifiedRows: [] as Record<string, unknown>[],
  count: 0,
  times: new Map<unknown, string>(),
  links: new Map<string, Set<number>>(),
  deletedTables: [] as string[],
  invalidated: vi.fn(),
}));

const dialect = new SQLiteSyncDialect();
function conditionParams(condition: unknown): unknown[] {
  return dialect.sqlToQuery(condition as never).params;
}

const tx = vi.hoisted(() => ({
  select: vi.fn(() => ({
    from: vi.fn((table: unknown) => ({
      where: vi.fn((condition: unknown) => ({
        all: vi.fn(() => conditionParams(condition)
          .flatMap((id) => state.times.has(`${getTableName(table as never)}:${id}`)
            ? [{ time: state.times.get(`${getTableName(table as never)}:${id}`)! }]
            : [])),
      })),
    })),
  })),
  delete: vi.fn((table: unknown) => ({
    where: vi.fn((condition: unknown) => ({
      run: vi.fn(() => {
        const name = getTableName(table as never);
        const [projectId, eventId] = conditionParams(condition) as number[];
        state.deletedTables.push(name);
        const key = `${name}:${projectId}`;
        const existed = state.links.get(key)?.delete(eventId) ?? false;
        return { changes: existed ? 1 : 0 };
      }),
    })),
  })),
}));

const db = vi.hoisted(() => ({
  transaction: vi.fn((fn: (value: typeof tx) => unknown) => fn(tx)),
}));

const sqlite = vi.hoisted(() => ({
  prepare: vi.fn((sql: string) => ({
    get: vi.fn((...params: unknown[]) => {
      state.prepared.push({ sql, params });
      return { count: state.count };
    }),
    all: vi.fn((...params: unknown[]) => {
      state.prepared.push({ sql, params });
      if (sql.includes('FROM project_file_changes pfc') && !sql.includes('UNION ALL')) return state.fileRows;
      if (sql.includes('FROM project_website_visits pwv') && !sql.includes('UNION ALL')) return state.websiteRows;
      return state.unifiedRows;
    }),
  })),
}));

vi.mock('../db/client', () => ({ db, sqlite }));
vi.mock('../projects/query', () => ({
  assertProjectExists: (id: number) => {
    if (id !== 1) throw new Error('project not found');
  },
}));
vi.mock('./checkpoints', () => ({ invalidateCheckpointDays: state.invalidated }));

import { deleteEventAttributions } from './attribution';
import { queryEvents } from './query';

beforeEach(() => {
  vi.clearAllMocks();
  state.prepared = [];
  state.fileRows = [];
  state.websiteRows = [];
  state.unifiedRows = [];
  state.count = 0;
  state.times = new Map();
  state.links = new Map();
  state.deletedTables = [];
});

describe('queryEvents', () => {
  it('uses one parameter set for count and data and appends normalized pagination', () => {
    state.count = 1;
    state.unifiedRows = [{ id: 1, kind: 'commit', time: 't', payload: '{"hash":"h"}' }];

    const result = queryEvents(1, { kinds: ['commit'], start: 'a', end: 'z', page: 2, pageSize: 0 });

    expect(result).toEqual({ total: 1, page: 2, pageSize: 50, rows: [{ id: 1, kind: 'commit', time: 't', hash: 'h' }] });
    expect(state.prepared[0].params).toEqual([1, 'a', 'z']);
    expect(state.prepared[1].params).toEqual([1, 'a', 'z', 50, 50]);
  });

  it('filters filepaths before paginating on the specialized path', () => {
    state.fileRows = [
      { id: 3, time: '3', changeType: 'modify', filename: 'c.ts', filepath: '/src/c.ts', filepathNorm: '/src/c.ts', directory: '/src', directoryId: 1, extra: '{}' },
      { id: 2, time: '2', changeType: 'modify', filename: 'skip.js', filepath: '/src/skip.js', filepathNorm: '/src/skip.js', directory: '/src', directoryId: 1, extra: '{}' },
      { id: 1, time: '1', changeType: 'create', filename: 'a.ts', filepath: '/src/a.ts', filepathNorm: '/src/a.ts', directory: '/src', directoryId: 1, extra: '{}' },
    ];

    const result = queryEvents(1, { filePath: { include: ['*.ts'] }, page: 2, pageSize: 1 });

    expect(result.total).toBe(2);
    expect(result.rows.map((row) => row.id)).toEqual([1]);
    expect(state.prepared).toHaveLength(1);
    expect(state.prepared[0].sql).not.toContain('LIMIT');
    expect(state.prepared[0].params).toEqual([1, '%.ts%']);
  });

  it('uses the URL-specialized path and paginates after matching rules', () => {
    state.websiteRows = [
      { id: 3, time: '3', name: null, url: 'https://other.test', browserProfile: 'Work', browserProfileId: 2, extra: '{}' },
      { id: 2, time: '2', name: 'Two', url: 'https://docs.test/two', browserProfile: 'Work', browserProfileId: 2, extra: '{}' },
      { id: 1, time: '1', name: 'One', url: 'https://docs.test/one', browserProfile: 'Work', browserProfileId: 2, extra: '{}' },
    ];

    const result = queryEvents(1, { urlRules: [{ pattern: 'docs.test', matchType: 'domain' }], page: 2, pageSize: 1 });

    expect(result.total).toBe(2);
    expect(result.rows.map((row) => row.id)).toEqual([1]);
    expect(state.prepared[0].sql).toContain('FROM project_website_visits pwv');
  });

  it('returns empty without querying when a specialized filter is incompatible with selected kinds', () => {
    expect(queryEvents(1, { kinds: ['commit'], filePath: { include: ['src'] } })).toEqual({ total: 0, page: 1, pageSize: 50, rows: [] });
    expect(queryEvents(1, { kinds: ['file_change'], urlRules: [{ pattern: 'x', matchType: 'contains' }] })).toEqual({ total: 0, page: 1, pageSize: 50, rows: [] });
    expect(sqlite.prepare).not.toHaveBeenCalled();
  });
});

describe('deleteEventAttributions', () => {
  it('deletes junction rows only, reports the mixed-kind count, and invalidates event times', () => {
    state.links.set('project_file_changes:1', new Set([10]));
    state.links.set('project_website_visits:1', new Set([20]));
    state.links.set('project_commits:1', new Set([30]));
    state.times.set('file_changes:10', '2026-01-01T00:00:00.000Z');
    state.times.set('website_visits:20', '2026-02-01T00:00:00.000Z');
    state.times.set('commits:30', '2026-03-01T00:00:00.000Z');

    expect(deleteEventAttributions(1, [
      { kind: 'file_change', id: 10 },
      { kind: 'website_visit', id: 20 },
      { kind: 'commit', id: 30 },
      { kind: 'commit', id: 999 },
    ])).toEqual({ deleted: 3 });

    expect(state.deletedTables).toEqual(['project_file_changes', 'project_website_visits', 'project_commits', 'project_commits']);
    expect(state.deletedTables).not.toEqual(expect.arrayContaining(['file_changes', 'website_visits', 'commits']));
    expect(state.invalidated).toHaveBeenCalledWith([
      { projectId: 1, time: '2026-01-01T00:00:00.000Z' },
      { projectId: 1, time: '2026-02-01T00:00:00.000Z' },
      { projectId: 1, time: '2026-03-01T00:00:00.000Z' },
    ], tx);
  });

  it('rejects an invalid kind before beginning a transaction or mutation', () => {
    expect(() => deleteEventAttributions(1, [
      { kind: 'file_change', id: 10 },
      { kind: 'invalid', id: 20 },
    ] as never)).toThrow('invalid kind');
    expect(db.transaction).not.toHaveBeenCalled();
    expect(tx.delete).not.toHaveBeenCalled();
    expect(state.invalidated).not.toHaveBeenCalled();
  });
});
