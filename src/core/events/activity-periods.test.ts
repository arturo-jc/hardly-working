import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EventKind } from '../../shared/types/event';

type TestEvent = { time: string; kind: EventKind; n: number };

const fakeDatabase = vi.hoisted(() => ({
  projectParams: {
    idleTimeoutSeconds: 15 * 60,
    trailingDurationSeconds: 2 * 60,
  } as { idleTimeoutSeconds: number; trailingDurationSeconds: number } | undefined,
  events: [] as TestEvent[],
}));

vi.mock('../db/client', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ get: () => fakeDatabase.projectParams }),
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
  currentTimezone: vi.fn(),
  getProjectCheckpoints: vi.fn(),
  putCheckpoint: vi.fn(),
}));

import { resolveActivityPeriods } from './activity-periods';

const PROJECT_ID = 1;

function event(time: string, kind: EventKind = 'file_change'): TestEvent {
  return { time, kind, n: 1 };
}

describe('resolveActivityPeriods', () => {
  beforeEach(() => {
    fakeDatabase.projectParams = {
      idleTimeoutSeconds: 15 * 60,
      trailingDurationSeconds: 2 * 60,
    };
    fakeDatabase.events = [];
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
});
