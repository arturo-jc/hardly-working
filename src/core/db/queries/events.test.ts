import { describe, expect, it } from 'vitest';

import type { EventKind } from '../../../shared/types/event';
import type { EventFilters } from '../../../shared/types/filters';

import {
  buildEventsQuery,
  flattenEventRow,
  getIncludedKinds,
} from './events.mjs';

describe('buildEventsQuery', () => {
  it('applies kind, date, pagination, and page-size normalization', () => {
    const built = buildEventsQuery(7, {
      kinds: ['commit'],
      start: '2026-01-01T00:00:00.000Z',
      end: '2026-01-31T23:59:59.999Z',
      page: -4,
      pageSize: 900,
    });

    expect(built.dataSql).toContain("'commit' AS kind");
    expect(built.dataSql).not.toContain("'file_change' AS kind");
    expect(built.dataSql).not.toContain("'website_visit' AS kind");
    expect(built.dataSql).toContain('c.time >= ?');
    expect(built.dataSql).toContain('c.time <= ?');
    expect(built.params).toEqual([
      7,
      '2026-01-01T00:00:00.000Z',
      '2026-01-31T23:59:59.999Z',
    ]);
    expect(built.page).toBe(1);
    expect(built.pageSize).toBe(500);
  });

  it('orders parameters by union arm and uses the identical query for count and data', () => {
    const built = buildEventsQuery(9, {
      start: 'start',
      end: 'end',
      page: 2,
      pageSize: 10,
    });

    expect(built.params).toEqual([
      9, 'start', 'end',
      9, 'start', 'end',
      9, 'start', 'end',
    ]);
    const countInner = built.countSql.slice('SELECT COUNT(*) AS count FROM ('.length, -1);
    expect(built.dataSql).toBe(`${countInner} ORDER BY time DESC LIMIT ? OFFSET ?`);
  });

  it.each<[EventFilters, Record<EventKind, boolean>]>([
    [{ kinds: ['commit'], directoryIds: [1] }, { file_change: false, website_visit: false, commit: false }],
    [{ kinds: ['file_change'], repoIds: [2] }, { file_change: false, website_visit: false, commit: false }],
    [{ kinds: ['website_visit'], changeTypes: ['modify'] }, { file_change: false, website_visit: false, commit: false }],
  ])('suppresses kinds incompatible with their filters', (filters, expected) => {
    expect(getIncludedKinds(filters)).toEqual(expected);
    const built = buildEventsQuery(1, filters);
    expect(built.params).toEqual([]);
    expect(built.countSql).toContain('WHERE 0');
  });
});

describe('flattenEventRow', () => {
  it.each([
    ['file_change', { changeType: 'modify', filename: 'a.ts', filepath: '/a.ts', directory: '/', directoryId: 1, extra: { editor: 'x' } }],
    ['website_visit', { name: 'Docs', url: 'https://example.test', browserProfile: 'Work', browserProfileId: 2, extra: { transition: 'link' } }],
    ['commit', { hash: 'abc', message: 'subject', description: 'body', repo: '/repo', repoId: 3, extra: { author: 'A' } }],
  ] as [EventKind, Record<string, unknown>][])('flattens %s payload fields onto the event', (kind, payload) => {
    expect(flattenEventRow({ id: 4, kind, time: 'now', payload: JSON.stringify(payload) }))
      .toEqual({ id: 4, kind, time: 'now', ...payload });
  });
});
