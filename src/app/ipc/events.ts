import { IPC } from '../../shared/ipc';
import type { EventAttributionRef } from '../../shared/types/event';
import type { EventFilters } from '../../shared/types/filters';
import {
  deleteEventAttributions,
  queryEvents,
} from '../../core/events/query';
import { registerIpc } from './registry';

registerIpc(
  IPC.EVENTS_QUERY,
  (_event, projectId: number, filters: EventFilters) => {
    return queryEvents(projectId, filters);
  },
);

registerIpc(
  IPC.EVENTS_DELETE_ATTRIBUTIONS,
  (_event, projectId: number, items: EventAttributionRef[]) => {
    return deleteEventAttributions(projectId, items);
  },
);
