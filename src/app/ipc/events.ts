import { IPC } from '../../shared/ipc';
import type { EventAttributionRef } from '../../shared/types/event';
import type {
  EventDayCountFilters,
  EventFilters,
} from '../../shared/types/filters';
import { queryEventDayCounts } from '../../core/events/day-counts';
import { deleteEventAttributions } from '../../core/events/attribution';
import { queryEvents } from '../../core/events/query';
import { registerIpc } from './registry';

registerIpc(
  IPC.EVENTS_QUERY,
  (_event, projectId: number, filters: EventFilters) => {
    return queryEvents(projectId, filters);
  },
  { diagnosticsHttp: true },
);

registerIpc(
  IPC.EVENTS_DAY_COUNTS,
  (_event, projectId: number, filters: EventDayCountFilters) => {
    return queryEventDayCounts(projectId, filters);
  },
  { diagnosticsHttp: true },
);

registerIpc(
  IPC.EVENTS_DELETE_ATTRIBUTIONS,
  (_event, projectId: number, items: EventAttributionRef[]) => {
    return deleteEventAttributions(projectId, items);
  },
  { diagnosticsHttp: true },
);
