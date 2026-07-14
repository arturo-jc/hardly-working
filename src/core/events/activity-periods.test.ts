import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EventKind } from '../../shared/types/event';

type TestEvent = { time: string; kind: EventKind; n: number };

const fakeDatabase = vi.hoisted(() => ({
  projectParams: {
    idleTimeoutSeconds: 15 * 60,
    trailingDurationSeconds: 2 * 60,
  } as { idleTimeoutSeconds: number; trailingDurationSeconds: number } | undefined,
  events: [] as TestEvent[],
  createdAt: '2026-01-01 00:00:00',
  queries: [] as { start: string; end: string }[],
}));

const checkpointMocks = vi.hoisted(() => ({
  timezone: 'UTC',
  checkpoints: new Map<string, number>(),
  putCheckpoints: vi.fn(),
}));

vi.mock('../db/client', () => ({
  db: {
    select: (selection: Record<string, unknown>) => ({
      from: () => ({
        where: () => ({
          get: () =>
            'createdAt' in selection
              ? { createdAt: fakeDatabase.createdAt }
              : fakeDatabase.projectParams,
        }),
      }),
    }),
  },
  sqlite: {
    prepare: () => ({
      all: ({ start, end }: { start: string; end: string }) => {
        fakeDatabase.queries.push({ start, end });
        return fakeDatabase.events.filter(
          ({ time }) => time >= start && time <= end,
        );
      },
    }),
  },
}));

vi.mock('./checkpoints', () => ({
  currentTimezone: () => checkpointMocks.timezone,
  getProjectCheckpoints: () => new Map(checkpointMocks.checkpoints),
  localDayKey: (ms: number) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
  putCheckpoints: checkpointMocks.putCheckpoints,
}));

import { resolveActivityPeriods } from './activity-periods';
import { resolveDailyTotals, resolveTotalDuration } from './activity-totals';

const PROJECT_ID = 1;

function event(time: string, kind: EventKind = 'file_change'): TestEvent {
  return { time, kind, n: 1 };
}

describe('resolveActivityPeriods', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'UTC');
    vi.useFakeTimers();
    vi.setSystemTime('2026-07-13T12:00:00.000Z');
    fakeDatabase.projectParams = {
      idleTimeoutSeconds: 15 * 60,
      trailingDurationSeconds: 2 * 60,
    };
    fakeDatabase.events = [];
    fakeDatabase.queries = [];
    fakeDatabase.createdAt = '2026-01-01 00:00:00';
    checkpointMocks.timezone = 'UTC';
    checkpointMocks.checkpoints.clear();
    checkpointMocks.putCheckpoints.mockReset();
    checkpointMocks.putCheckpoints.mockImplementation(
      (_projectId: number, _timezone: string, rows: { day: string; totalSeconds: number }[]) => {
        for (const row of rows) checkpointMocks.checkpoints.set(row.day, row.totalSeconds);
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('credits the trailing duration after a single event', () => {
    fakeDatabase.events = [event('2026-07-13T10:05:00.000Z', 'commit')];

    const result = resolveActivityPeriods(
      PROJECT_ID,
      '2026-07-13T10:00:00.000Z',
      '2026-07-13T11:00:00.000Z',
    );

    expect(result.periods).toEqual([
      {
        start: '2026-07-13T10:05:00.000Z',
        end: '2026-07-13T10:07:00.000Z',
        durationSeconds: 120,
        counts: { file_change: 0, website_visit: 0, commit: 1 },
        truncatedLeft: false,
        truncatedRight: false,
      },
    ]);
  });

  it('keeps events exactly at the idle timeout together and splits a larger gap', () => {
    fakeDatabase.events = [
      event('2026-07-13T10:00:00.000Z'),
      event('2026-07-13T10:15:00.000Z', 'website_visit'),
      event('2026-07-13T10:30:01.000Z', 'commit'),
    ];

    const result = resolveActivityPeriods(
      PROJECT_ID,
      '2026-07-13T09:00:00.000Z',
      '2026-07-13T11:00:00.000Z',
    );

    expect(result.periods).toEqual([
      {
        start: '2026-07-13T10:00:00.000Z',
        end: '2026-07-13T10:17:00.000Z',
        durationSeconds: 17 * 60,
        counts: { file_change: 1, website_visit: 1, commit: 0 },
        truncatedLeft: false,
        truncatedRight: false,
      },
      {
        start: '2026-07-13T10:30:01.000Z',
        end: '2026-07-13T10:32:01.000Z',
        durationSeconds: 2 * 60,
        counts: { file_change: 0, website_visit: 0, commit: 1 },
        truncatedLeft: false,
        truncatedRight: false,
      },
    ]);
  });

  it('clips a period at both window boundaries', () => {
    fakeDatabase.events = [
      event('2026-07-13T09:55:00.000Z'),
      event('2026-07-13T10:05:00.000Z'),
      event('2026-07-13T10:12:00.000Z'),
    ];

    const result = resolveActivityPeriods(
      PROJECT_ID,
      '2026-07-13T10:00:00.000Z',
      '2026-07-13T10:10:00.000Z',
    );

    expect(result.periods).toEqual([
      {
        start: '2026-07-13T10:00:00.000Z',
        end: '2026-07-13T10:10:00.000Z',
        durationSeconds: 10 * 60,
        counts: { file_change: 3, website_visit: 0, commit: 0 },
        truncatedLeft: true,
        truncatedRight: true,
      },
    ]);
  });

  it('preserves total duration when a window is split into adjacent tiles', () => {
    fakeDatabase.events = [
      event('2026-07-13T10:00:00.000Z'),
      event('2026-07-13T10:10:00.000Z'),
    ];

    const resolveSeconds = (start: string, end: string) =>
      resolveActivityPeriods(PROJECT_ID, start, end).periods.reduce(
        (total, period) => total + period.durationSeconds,
        0,
      );

    const whole = resolveSeconds(
      '2026-07-13T10:00:00.000Z',
      '2026-07-13T10:20:00.000Z',
    );
    const firstTile = resolveSeconds(
      '2026-07-13T10:00:00.000Z',
      '2026-07-13T10:05:00.000Z',
    );
    const secondTile = resolveSeconds(
      '2026-07-13T10:05:00.000Z',
      '2026-07-13T10:20:00.000Z',
    );

    expect(whole).toBe(12 * 60);
    expect(firstTile + secondTile).toBe(whole);
  });

  it('tiles an activity period connected across a month boundary exactly', () => {
    fakeDatabase.createdAt = '2026-01-31 23:00:00';
    fakeDatabase.events = [
      event('2026-01-31T23:55:00.000Z'),
      event('2026-02-01T00:05:00.000Z'),
    ];

    const january = resolveTotalDuration(
      PROJECT_ID,
      '2026-01-31T23:00:00.000Z',
      '2026-02-01T00:00:00.000Z',
    ).totalSeconds;
    const february = resolveTotalDuration(
      PROJECT_ID,
      '2026-02-01T00:00:00.000Z',
      '2026-02-01T01:00:00.000Z',
    ).totalSeconds;
    const whole = resolveTotalDuration(
      PROJECT_ID,
      '2026-01-31T23:00:00.000Z',
      '2026-02-01T01:00:00.000Z',
    ).totalSeconds;

    expect([january, february]).toEqual([5 * 60, 7 * 60]);
    expect(january + february).toBe(whole);
  });

  it('matches a cached lifetime total to one uncached full-range fold', () => {
    vi.setSystemTime('2026-04-15T12:00:00.000Z');
    fakeDatabase.createdAt = '2026-01-15 00:00:00';
    fakeDatabase.events = [
      event('2026-01-31T23:55:00.000Z'),
      event('2026-02-01T00:05:00.000Z'),
      event('2026-03-08T10:00:00.000Z'),
      event('2026-04-10T16:00:00.000Z'),
    ];
    const end = '2026-04-15T00:00:00.000Z';
    const uncached = resolveTotalDuration(
      PROJECT_ID,
      '2026-01-15T00:00:00.000Z',
      end,
    ).totalSeconds;

    const firstLifetime = resolveTotalDuration(PROJECT_ID, null, end).totalSeconds;
    const writes = checkpointMocks.putCheckpoints.mock.calls.length;
    const cachedLifetime = resolveTotalDuration(PROJECT_ID, null, end).totalSeconds;

    expect(firstLifetime).toBe(uncached);
    expect(cachedLifetime).toBe(uncached);
    expect(checkpointMocks.putCheckpoints).toHaveBeenCalledTimes(writes);
  });

  it('uses local day boundaries across a DST transition', () => {
    vi.stubEnv('TZ', 'America/Winnipeg');
    checkpointMocks.timezone = 'America/Winnipeg';
    vi.setSystemTime('2026-05-15T12:00:00.000Z');
    fakeDatabase.createdAt = '2026-02-01 06:00:00';
    fakeDatabase.events = [
      event('2026-03-01T05:55:00.000Z'),
      event('2026-03-01T06:05:00.000Z'),
      event('2026-04-01T04:55:00.000Z'),
      event('2026-04-01T05:05:00.000Z'),
    ];
    const end = '2026-05-01T05:00:00.000Z';

    const lifetime = resolveTotalDuration(PROJECT_ID, null, end).totalSeconds;
    const uncached = resolveTotalDuration(
      PROJECT_ID,
      '2026-02-01T06:00:00.000Z',
      end,
    ).totalSeconds;

    expect(lifetime).toBe(uncached);
    const days = checkpointMocks.putCheckpoints.mock.calls.flatMap((call) =>
      (call[2] as { day: string }[]).map((row) => row.day),
    );
    expect(days).toContain('2026-03-08');
    expect(days).toContain('2026-03-09');
  });

  it('writes zero rows for every closed day and batches a cold month', () => {
    vi.setSystemTime('2026-02-10T12:00:00.000Z');
    fakeDatabase.createdAt = '2026-02-01 00:00:00';

    resolveTotalDuration(PROJECT_ID, null, '2026-02-10T12:00:00.000Z');

    const writes = checkpointMocks.putCheckpoints.mock.calls.flatMap((call) => call[2]);
    expect(writes).toHaveLength(9);
    expect(writes).toContainEqual({ day: '2026-02-04', totalSeconds: 0 });
    expect(fakeDatabase.queries).toHaveLength(2); // one closed-day batch + current live tail
  });

  it('fills a cold multi-month range with one resolver query per month', () => {
    vi.setSystemTime('2026-05-10T12:00:00.000Z');
    fakeDatabase.createdAt = '2026-01-01 00:00:00';

    resolveTotalDuration(PROJECT_ID, null, '2026-04-01T00:00:00.000Z');

    expect(checkpointMocks.checkpoints.size).toBe(90);
    expect(fakeDatabase.queries).toHaveLength(3);
  });

  it('never checkpoints the current day and reuses cached closed days', () => {
    vi.setSystemTime('2026-02-03T12:00:00.000Z');
    fakeDatabase.createdAt = '2026-02-01 00:00:00';
    const end = '2026-02-03T12:00:00.000Z';
    resolveTotalDuration(PROJECT_ID, null, end);
    const firstQueryCount = fakeDatabase.queries.length;
    resolveTotalDuration(PROJECT_ID, null, end);

    expect(checkpointMocks.checkpoints.has('2026-02-03')).toBe(false);
    expect(fakeDatabase.queries.length - firstQueryCount).toBe(1);
  });

  it('keeps a partial creation day live and does not checkpoint it', () => {
    vi.setSystemTime('2026-02-04T12:00:00.000Z');
    fakeDatabase.createdAt = '2026-02-01 12:00:00';
    fakeDatabase.events = [event('2026-02-01T13:00:00.000Z')];

    resolveTotalDuration(PROJECT_ID, null, '2026-02-04T00:00:00.000Z');

    expect(checkpointMocks.checkpoints.has('2026-02-01')).toBe(false);
    expect(checkpointMocks.checkpoints.has('2026-02-02')).toBe(true);
  });

  it('keeps an arbitrary historical end partial and does not poison that day', () => {
    vi.setSystemTime('2026-03-01T12:00:00.000Z');
    fakeDatabase.createdAt = '2026-02-01 00:00:00';

    resolveTotalDuration(PROJECT_ID, null, '2026-02-03T12:00:00.000Z');

    expect(checkpointMocks.checkpoints.has('2026-02-02')).toBe(true);
    expect(checkpointMocks.checkpoints.has('2026-02-03')).toBe(false);
  });

  it('returns checkpoint-backed daily totals and keeps the current day live', () => {
    vi.setSystemTime('2026-02-03T12:00:00.000Z');
    fakeDatabase.createdAt = '2026-02-01 00:00:00';
    fakeDatabase.events = [
      event('2026-02-01T10:00:00.000Z'),
      event('2026-02-03T10:00:00.000Z'),
    ];

    const first = resolveDailyTotals(
      PROJECT_ID,
      '2026-02-01T00:00:00.000Z',
      '2026-02-03T12:00:00.000Z',
    );
    const firstQueryCount = fakeDatabase.queries.length;
    const second = resolveDailyTotals(
      PROJECT_ID,
      '2026-02-01T00:00:00.000Z',
      '2026-02-03T12:00:00.000Z',
    );

    expect(first.totals).toEqual([
      { day: '2026-02-01', totalSeconds: 120 },
      { day: '2026-02-02', totalSeconds: 0 },
      { day: '2026-02-03', totalSeconds: 120 },
    ]);
    expect(second).toEqual(first);
    expect(checkpointMocks.checkpoints.has('2026-02-03')).toBe(false);
    expect(fakeDatabase.queries.length - firstQueryCount).toBe(1);
  });

  it('does not checkpoint partial heatmap edge days', () => {
    vi.setSystemTime('2026-03-01T12:00:00.000Z');
    fakeDatabase.createdAt = '2026-02-01 00:00:00';

    const result = resolveDailyTotals(
      PROJECT_ID,
      '2026-02-01T12:00:00.000Z',
      '2026-02-03T12:00:00.000Z',
    );

    expect(result.totals.map((total) => total.day)).toEqual([
      '2026-02-01',
      '2026-02-02',
      '2026-02-03',
    ]);
    expect(checkpointMocks.checkpoints.has('2026-02-01')).toBe(false);
    expect(checkpointMocks.checkpoints.has('2026-02-02')).toBe(true);
    expect(checkpointMocks.checkpoints.has('2026-02-03')).toBe(false);
  });
});
