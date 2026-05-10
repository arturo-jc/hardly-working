import type { EventDayCountFilters, EventFilters } from '../../../shared/types/filters';
import type { EventKind, EventRow } from '../../../shared/types/event';

export type EventsQuery = {
  countSql: string;
  dataSql: string;
  params: unknown[];
  page: number;
  pageSize: number;
};

export type EventDayCountsQuery = {
  sql: string;
  params: unknown[];
};

export type IncludedKinds = Record<EventKind, boolean>;

export type KindWhere = {
  where: string;
  params: unknown[];
};

export type RawUnifiedRow = {
  id: number;
  kind: EventKind;
  time: string;
  payload: string;
};

export function getIncludedKinds(filters?: EventFilters): IncludedKinds;

export function buildFileChangeWhere(
  projectId: number,
  filters?: EventFilters,
): KindWhere;

export function buildWebsiteVisitWhere(
  projectId: number,
  filters?: EventFilters,
): KindWhere;

export function buildCommitWhere(
  projectId: number,
  filters?: EventFilters,
): KindWhere;

export function buildEventsQuery(
  projectId: number,
  filters?: EventFilters,
): EventsQuery;

export type EventsRangeQuery = {
  sql: string;
  params: unknown[];
};

export function buildEventsRangeQuery(
  projectId: number,
  filters?: EventFilters,
): EventsRangeQuery;

export function buildEventDayCountsQuery(
  projectId: number,
  filters?: EventDayCountFilters,
): EventDayCountsQuery;

export function flattenEventRow(row: RawUnifiedRow): EventRow;
