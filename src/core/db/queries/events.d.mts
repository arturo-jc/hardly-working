import type { EventFilters } from '../../../shared/types/filters';
import type { EventKind, EventRow } from '../../../shared/types/event';

export type EventsQuery = {
  countSql: string;
  dataSql: string;
  params: unknown[];
  page: number;
  pageSize: number;
};

export type RawUnifiedRow = {
  id: number;
  kind: EventKind;
  time: string;
  payload: string;
};

export function buildEventsQuery(
  projectId: number,
  filters?: EventFilters,
): EventsQuery;

export function flattenEventRow(row: RawUnifiedRow): EventRow;
