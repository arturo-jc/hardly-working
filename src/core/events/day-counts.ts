import { sqlite } from '../db/client';
import type { DayCount, EventKind } from '../../shared/types/event';
import type { EventDayCountFilters } from '../../shared/types/filters';
import { buildEventDayCountsQuery } from '../db/queries/events.mjs';
import { projectExists } from '../projects/query';

export function queryEventDayCounts(
  projectId: number,
  filters: EventDayCountFilters = {},
): DayCount[] {
  if (!projectExists(projectId)) throw new Error('project not found');
  const { sql, params } = buildEventDayCountsQuery(projectId, filters);
  return sqlite.prepare(sql).all(...params) as {
    day: string;
    kind: EventKind;
    count: number;
  }[];
}
