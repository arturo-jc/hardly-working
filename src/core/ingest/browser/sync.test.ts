import { beforeEach, describe, expect, it, vi } from 'vitest';

const fakes = vi.hoisted(() => ({
  getResults: [] as unknown[],
  allResults: [] as unknown[],
  insertResults: [] as unknown[],
  updates: [] as unknown[],
  insertedValues: [] as unknown[],
  readMaxVisitId: vi.fn(),
  readVisitsAfter: vi.fn(),
  invalidate: vi.fn(),
}));

function chain() {
  const q: Record<string, unknown> = {};
  for (const method of ['select', 'from', 'where']) {
    q[method] = vi.fn(() => q);
  }
  q.get = vi.fn(() => fakes.getResults.shift());
  q.all = vi.fn(() => fakes.allResults.shift());
  return q;
}

const db = vi.hoisted(() => ({
  select: vi.fn(() => chain()),
  update: vi.fn(() => {
    const q: Record<string, unknown> = {};
    q.set = vi.fn((value) => {
      fakes.updates.push(value);
      return q;
    });
    q.where = vi.fn(() => q);
    q.run = vi.fn();
    return q;
  }),
  transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(tx)),
}));

const tx = vi.hoisted(() => ({
  insert: vi.fn(() => {
    const q: Record<string, unknown> = {};
    q.values = vi.fn((value) => {
      fakes.insertedValues.push(value);
      return q;
    });
    q.onConflictDoNothing = vi.fn(() => q);
    q.returning = vi.fn(() => q);
    q.get = vi.fn(() => fakes.insertResults.shift());
    q.run = vi.fn(() => fakes.insertResults.shift());
    return q;
  }),
  select: vi.fn(() => chain()),
}));

vi.mock('../../db/client', () => ({ db }));
vi.mock('../../events/checkpoints', () => ({
  invalidateCheckpointMonths: fakes.invalidate,
}));
vi.mock('./chrome-history-reader', () => ({
  chromeTimeToIso: (value: number) => new Date(value).toISOString(),
  readMaxVisitId: fakes.readMaxVisitId,
  readVisitsAfter: fakes.readVisitsAfter,
}));

import { syncBrowserProfile } from './sync';

const profile = { id: 4, path: '/chrome/Profile 1', syncCursor: '10' };
const visit = {
  id: 11,
  url: 'https://example.com/work',
  title: 'Work',
  visit_time: Date.parse('2025-01-02T03:04:05.000Z'),
};
const rule = { id: 1, pattern: 'example.com', matchType: 'domain' };

function arrangeProfile(value: {
  id: number;
  path: string;
  syncCursor: string | null;
} = profile) {
  fakes.getResults.push(value);
}

beforeEach(() => {
  vi.clearAllMocks();
  fakes.getResults.length = 0;
  fakes.allResults.length = 0;
  fakes.insertResults.length = 0;
  fakes.updates.length = 0;
  fakes.insertedValues.length = 0;
  db.select.mockImplementation(() => chain());
  tx.select.mockImplementation(() => chain());
});

describe('syncBrowserProfile', () => {
  it('establishes a new source cursor without importing history', async () => {
    arrangeProfile({ ...profile, syncCursor: null });
    fakes.readMaxVisitId.mockReturnValue(42);

    await expect(syncBrowserProfile(profile.id)).resolves.toEqual({ imported: 0 });

    expect(fakes.readVisitsAfter).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
    expect(fakes.updates).toContainEqual(expect.objectContaining({ syncCursor: '42' }));
  });

  it('imports only visits after the cursor and retains unmatched canonical visits', async () => {
    arrangeProfile();
    fakes.readVisitsAfter.mockReturnValue([visit]);
    fakes.allResults.push([]); // no linked projects
    fakes.insertResults.push({ id: 101 });

    await expect(syncBrowserProfile(profile.id)).resolves.toEqual({ imported: 1 });

    expect(fakes.readVisitsAfter).toHaveBeenCalledWith(profile.path, 10);
    expect(fakes.insertedValues).toContainEqual(
      expect.objectContaining({ url: visit.url, browserProfileId: profile.id }),
    );
    expect(fakes.invalidate).toHaveBeenCalledWith([], tx);
    expect(fakes.updates).toContainEqual(expect.objectContaining({ syncCursor: '11' }));
  });

  it('attributes one visit to every matching project', async () => {
    arrangeProfile();
    fakes.readVisitsAfter.mockReturnValue([visit]);
    fakes.allResults.push(
      [
        { pbpId: 20, projectId: 2 },
        { pbpId: 30, projectId: 3 },
      ],
      [rule],
      [rule],
    );
    fakes.insertResults.push({ id: 101 }, { changes: 1 }, { changes: 1 });

    await syncBrowserProfile(profile.id);

    expect(fakes.insertedValues).toEqual(
      expect.arrayContaining([
        { projectId: 2, websiteVisitId: 101 },
        { projectId: 3, websiteVisitId: 101 },
      ]),
    );
    expect(fakes.invalidate).toHaveBeenCalledWith(
      [
        { projectId: 2, time: '2025-01-02T03:04:05.000Z' },
        { projectId: 3, time: '2025-01-02T03:04:05.000Z' },
      ],
      tx,
    );
  });

  it('lets an existing canonical visit gain attribution without counting a duplicate', async () => {
    arrangeProfile();
    fakes.readVisitsAfter.mockReturnValue([visit]);
    fakes.allResults.push([{ pbpId: 20, projectId: 2 }], [rule]);
    fakes.insertResults.push(undefined, { changes: 1 });
    fakes.getResults.push({ id: 77 });

    await expect(syncBrowserProfile(profile.id)).resolves.toEqual({ imported: 0 });

    expect(fakes.insertedValues).toContainEqual({ projectId: 2, websiteVisitId: 77 });
    expect(fakes.invalidate).toHaveBeenCalledWith(
      [{ projectId: 2, time: '2025-01-02T03:04:05.000Z' }],
      tx,
    );
  });

  it('treats duplicate canonical and junction rows as harmless', async () => {
    arrangeProfile();
    fakes.readVisitsAfter.mockReturnValue([visit]);
    fakes.allResults.push([{ pbpId: 20, projectId: 2 }], [rule]);
    fakes.insertResults.push(undefined, { changes: 0 });
    fakes.getResults.push({ id: 77 });

    await expect(syncBrowserProfile(profile.id)).resolves.toEqual({ imported: 0 });

    expect(fakes.invalidate).toHaveBeenCalledWith([], tx);
    expect(fakes.updates).toContainEqual(expect.objectContaining({ syncCursor: '11' }));
  });

  it('leaves the cursor untouched when history cannot be read or processing fails', async () => {
    arrangeProfile();
    fakes.readVisitsAfter.mockReturnValue(null);
    await syncBrowserProfile(profile.id);
    expect(db.update).not.toHaveBeenCalled();

    vi.clearAllMocks();
    fakes.getResults.length = 0;
    arrangeProfile();
    fakes.readVisitsAfter.mockReturnValue([visit]);
    fakes.allResults.push([]);
    db.transaction.mockImplementationOnce(() => {
      throw new Error('write failed');
    });

    await expect(syncBrowserProfile(profile.id)).rejects.toThrow('write failed');
    expect(db.update).not.toHaveBeenCalled();
  });
});
