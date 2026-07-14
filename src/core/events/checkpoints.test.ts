import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  deletes: [] as unknown[],
  rows: [] as { day: string; totalSeconds: number }[],
}));

vi.mock('../db/client', () => ({
  db: {
    delete: () => ({
      where: (condition: unknown) => ({
        run: () => database.deletes.push(condition),
      }),
    }),
    select: () => ({
      from: () => ({
        where: () => ({ all: () => database.rows }),
      }),
    }),
  },
}));

import {
  getProjectCheckpoints,
  invalidateCheckpointDays,
  invalidateProjectCheckpoints,
} from './checkpoints';

const dialect = new SQLiteSyncDialect();

function deleteParams(index = 0): unknown[] {
  return dialect.sqlToQuery(database.deletes[index] as never).params;
}

describe('checkpoint invalidation', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'UTC');
    vi.useFakeTimers();
    vi.setSystemTime('2026-07-15T12:00:00.000Z');
    database.deletes = [];
    database.rows = [];
  });

  it.each([
    ['adding', '2026-02-01T00:01:00.000Z'],
    ['removing', '2026-02-01T00:01:00.000Z'],
  ])('%s the first event after midnight invalidates both adjacent days', () => {
    invalidateCheckpointDays([{ projectId: 7, time: '2026-02-01T00:01:00.000Z' }]);

    expect(deleteParams()).toEqual(expect.arrayContaining([7, '2026-01-31', '2026-02-01']));
  });

  it.each(['adding', 'removing'])(
    '%s the last event before midnight invalidates both adjacent days',
    () => {
      invalidateCheckpointDays([{ projectId: 7, time: '2026-01-31T23:59:00.000Z' }]);

      expect(deleteParams()).toEqual(expect.arrayContaining([7, '2026-01-31', '2026-02-01']));
    },
  );

  it('invalidates yesterday for a fresh event just after midnight', () => {
    vi.setSystemTime('2026-07-01T00:02:00.000Z');

    invalidateCheckpointDays([{ projectId: 4, time: '2026-07-01T00:01:00.000Z' }]);

    expect(deleteParams()).toEqual(expect.arrayContaining([4, '2026-06-30']));
    expect(deleteParams()).not.toContain('2026-07-01');
  });

  it('invalidates retroactive git and browser attributions for each affected project', () => {
    invalidateCheckpointDays([
      { projectId: 2, time: '2025-11-10T12:00:00.000Z' },
      { projectId: 3, time: '2026-01-20T12:00:00.000Z' },
    ]);

    expect(database.deletes).toHaveLength(2);
    expect(deleteParams(0)).toEqual(expect.arrayContaining([2, '2025-11-10']));
    expect(deleteParams(1)).toEqual(expect.arrayContaining([3, '2026-01-20']));
  });

  it('does not invalidate unrelated days', () => {
    invalidateCheckpointDays([{ projectId: 2, time: '2026-02-10T12:00:00.000Z' }]);

    expect(deleteParams()).toEqual([2, '2026-02-10']);
  });

  it('is an in-memory no-op for a fresh event well inside today', () => {
    invalidateCheckpointDays([{ projectId: 2, time: '2026-07-15T12:00:00.000Z' }]);

    expect(database.deletes).toHaveLength(0);
  });

  it('parameter changes can invalidate every checkpoint for the project', () => {
    invalidateProjectCheckpoints(9);

    expect(deleteParams()).toEqual([9]);
  });

  it('purges checkpoints from the previous timezone before returning cached totals', () => {
    database.rows = [{ day: '2026-03-08', totalSeconds: 42 }];

    const result = getProjectCheckpoints(5, 'America/Winnipeg');

    expect(deleteParams()).toEqual([5, 'America/Winnipeg']);
    expect(result).toEqual(new Map([['2026-03-08', 42]]));
  });
});
