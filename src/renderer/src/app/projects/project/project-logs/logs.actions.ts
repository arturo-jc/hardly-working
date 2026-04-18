import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { EventAttributionRef, EventFilters, EventsResponse } from '@shared/ipc';

export const LogsActions = createActionGroup({
  source: 'Logs',
  events: {
    'Fetch Logs Triggered': props<{ projectId: number; filters: EventFilters }>(),
    'Fetch Logs Success': props<{ projectId: number; response: EventsResponse }>(),
    'Fetch Logs Failure': props<{ projectId: number; error: string }>(),

    'Delete Log Attributions Triggered': props<{
      projectId: number;
      items: EventAttributionRef[];
    }>(),
    'Delete Log Attributions Success': props<{
      projectId: number;
      items: EventAttributionRef[];
    }>(),
    'Delete Log Attributions Failure': props<{ projectId: number; error: string }>(),

    'Logs Cleared': emptyProps(),
  },
});
