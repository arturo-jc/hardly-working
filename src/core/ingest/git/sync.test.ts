import { beforeEach, describe, expect, it, vi } from 'vitest';

const fakes = vi.hoisted(() => ({
  repo: null as null | { id: number; path: string; syncCursor: string | null },
  existing: [] as unknown[],
  insertResults: [] as unknown[],
  attributionRows: [] as { project_id: number }[][],
  insertedValues: [] as unknown[],
  updates: [] as unknown[],
  git: vi.fn(),
  invalidate: vi.fn(),
}));

function selectChain(result: () => unknown) {
  const q: Record<string, unknown> = {};
  for (const method of ['from', 'where']) q[method] = vi.fn(() => q);
  q.get = vi.fn(result);
  return q;
}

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
    return q;
  }),
  select: vi.fn(() => selectChain(() => fakes.existing.shift())),
}));

const attribution = vi.hoisted(() => ({
  all: vi.fn(() => fakes.attributionRows.shift() ?? []),
}));

const db = vi.hoisted(() => ({
  select: vi.fn(() => selectChain(() => fakes.repo)),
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
  transaction: vi.fn((fn: (value: unknown) => unknown) => fn(tx)),
}));

vi.mock('node:child_process', () => ({
  execFile: Object.assign(
    (...args: unknown[]) => {
      const callback = args.at(-1) as (error: Error | null, value?: unknown) => void;
      (fakes.git(...args.slice(0, -1)) as Promise<string>).then(
        (stdout: string) => callback(null, { stdout, stderr: '' }),
        (error: unknown) =>
          callback(error instanceof Error ? error : new Error(String(error))),
      );
    },
    { [Symbol.for('nodejs.util.promisify.custom')]: undefined },
  ),
}));
vi.mock('../../db/client', () => ({
  db,
  sqlite: { prepare: vi.fn(() => attribution) },
}));
vi.mock('../../events/checkpoints', () => ({
  invalidateCheckpointMonths: fakes.invalidate,
}));

import { syncRepo } from './sync';

const oldHash = '1'.repeat(40);
const newHash = '2'.repeat(40);
const repo = { id: 5, path: '/code/repo', syncCursor: oldHash };
const time = '2025-01-02T03:04:05.000Z';
const meta = `${newHash}\x1f${time}\x1fsubject\x1fbody\x1e`;
const files = `${newHash}\nsrc/index.ts\n`;

function gitSuccess({ cursorValid = true, log = meta, names = files } = {}) {
  fakes.git.mockImplementation((_command, args: string[]) => {
    if (args.includes('rev-parse')) return Promise.resolve(newHash);
    if (args.includes('cat-file'))
      return cursorValid ? Promise.resolve('') : Promise.reject(new Error('missing'));
    if (args.some((arg) => arg.includes('--name-only'))) return Promise.resolve(names);
    return Promise.resolve(log);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  fakes.repo = { ...repo };
  fakes.existing.length = 0;
  fakes.insertResults.length = 0;
  fakes.attributionRows.length = 0;
  fakes.insertedValues.length = 0;
  fakes.updates.length = 0;
  db.transaction.mockImplementation((fn: (value: unknown) => unknown) => fn(tx));
});

describe('syncRepo', () => {
  it('establishes a new source cursor without importing history', async () => {
    fakes.repo = { ...repo, syncCursor: null };
    gitSuccess();

    await expect(syncRepo(repo.id)).resolves.toEqual({ imported: 0 });

    expect(db.transaction).not.toHaveBeenCalled();
    expect(fakes.updates).toContainEqual(expect.objectContaining({ syncCursor: newHash }));
  });

  it('uses a valid cursor to import only newer commits and retain unmatched canonicals', async () => {
    gitSuccess();
    fakes.insertResults.push({ id: 9 });

    await expect(syncRepo(repo.id)).resolves.toEqual({ imported: 1 });

    expect(fakes.git).toHaveBeenCalledWith(
      'git',
      expect.arrayContaining([`${oldHash}..HEAD`]),
      expect.any(Object),
    );
    expect(fakes.insertedValues).toContainEqual(
      expect.objectContaining({ hash: newHash, repoId: repo.id }),
    );
    expect(fakes.invalidate).toHaveBeenCalledWith([], tx);
  });

  it('falls back safely to HEAD when the git cursor is missing', async () => {
    gitSuccess({ cursorValid: false });
    fakes.insertResults.push({ id: 9 });

    await syncRepo(repo.id);

    expect(fakes.git).toHaveBeenCalledWith(
      'git',
      expect.arrayContaining(['HEAD']),
      expect.any(Object),
    );
    expect(fakes.updates).toContainEqual(expect.objectContaining({ syncCursor: newHash }));
  });

  it('attributes only touched files under linked directories and invalidates new attributions', async () => {
    gitSuccess();
    fakes.insertResults.push({ id: 9 });
    fakes.attributionRows.push([{ project_id: 3 }]);

    await syncRepo(repo.id);

    expect(attribution.all).toHaveBeenCalledWith(
      9,
      repo.id,
      JSON.stringify(['/code/repo/src/index.ts']),
    );
    expect(fakes.invalidate).toHaveBeenCalledWith(
      [{ projectId: 3, time }],
      tx,
    );

    vi.clearAllMocks();
    fakes.insertResults.push({ id: 10 });
    gitSuccess({ names: `${newHash}\n` });
    await syncRepo(repo.id);
    expect(attribution.all).not.toHaveBeenCalled();
  });

  it('lets an existing canonical commit gain missing attribution without counting duplicates', async () => {
    gitSuccess();
    fakes.insertResults.push(undefined);
    fakes.existing.push({ id: 44 });
    fakes.attributionRows.push([{ project_id: 3 }]);

    await expect(syncRepo(repo.id)).resolves.toEqual({ imported: 0 });

    expect(attribution.all).toHaveBeenCalledWith(44, repo.id, expect.any(String));
    expect(fakes.invalidate).toHaveBeenCalledWith([{ projectId: 3, time }], tx);
  });

  it('treats duplicate canonical and junction rows as harmless', async () => {
    gitSuccess();
    fakes.insertResults.push(undefined);
    fakes.existing.push({ id: 44 });
    fakes.attributionRows.push([]);

    await expect(syncRepo(repo.id)).resolves.toEqual({ imported: 0 });

    expect(fakes.invalidate).toHaveBeenCalledWith([], tx);
    expect(fakes.updates).toContainEqual(expect.objectContaining({ syncCursor: newHash }));
  });

  it('leaves the cursor untouched after git or processing failures', async () => {
    fakes.git.mockRejectedValue(new Error('git failed'));
    await expect(syncRepo(repo.id)).resolves.toEqual({ imported: 0 });
    expect(db.update).not.toHaveBeenCalled();

    vi.clearAllMocks();
    gitSuccess();
    fakes.insertResults.push({ id: 9 });
    db.transaction.mockImplementationOnce(() => {
      throw new Error('write failed');
    });
    await expect(syncRepo(repo.id)).rejects.toThrow('write failed');
    expect(db.update).not.toHaveBeenCalled();
  });
});
