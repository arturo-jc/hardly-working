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
}));

const checkpointMocks = vi.hoisted(() => ({
  timezone: 'UTC',
  checkpoints: new Map<string, number>(),
  putCheckpoint: vi.fn(),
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
      all: ({ start, end }: { start: string; end: string }) =>
        fakeDatabase.events.filter(
          ({ time }) => time >= start && time <= end,
        ),
    }),
  },
}));

vi.mock('./checkpoints', () => ({
  currentTimezone: () => checkpointMocks.timezone,
  getProjectCheckpoints: () => new Map(checkpointMocks.checkpoints),
  putCheckpoint: checkpointMocks.putCheckpoint,
}));

import { resolveActivityPeriods } from './activity-periods';
import { resolveTotalDuration } from './activity-totals';

const PROJECT_ID = 1;

function event(time: string, kind: EventKind = 'file_change'): TestEvent {
  return { time, kind, n: 1 };
}

describe('resolveActivityPeriods', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime('2026-07-13T12:00:00.000Z');
    fakeDatabase.projectParams = {
      idleTimeoutSeconds: 15 * 60,
      trailingDurationSeconds: 2 * 60,
    };
    fakeDatabase.events = [];
    fakeDatabase.createdAt = '2026-01-01 00:00:00';
    checkpointMocks.timezone = 'UTC';
    checkpointMocks.checkpoints.clear();
    checkpointMocks.putCheckpoint.mockReset();
    checkpointMocks.putCheckpoint.mockImplementation(
      (_projectId: number, month: string, _timezone: string, seconds: number) => {
        checkpointMocks.checkpoints.set(month, seconds);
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
    const writes = checkpointMocks.putCheckpoint.mock.calls.length;
    const cachedLifetime = resolveTotalDuration(PROJECT_ID, null, end).totalSeconds;

    expect(firstLifetime).toBe(uncached);
    expect(cachedLifetime).toBe(uncached);
    expect(checkpointMocks.putCheckpoint).toHaveBeenCalledTimes(writes);
  });

  it('uses local month boundaries across DST-transition months', () => {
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
    expect(checkpointMocks.putCheckpoint.mock.calls.map((call) => call[1])).toEqual([
      '2026-02',
      '2026-03',
      '2026-04',
    ]);
  });
});
