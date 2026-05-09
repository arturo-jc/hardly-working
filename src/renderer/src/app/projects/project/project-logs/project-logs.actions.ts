import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { EventAttributionRef, EventsResponse } from '@shared/types/event';
import type { EventFilters } from '@shared/types/filters';

export const LogsActions = createActionGroup({
  source: 'Logs',
  events: {
    'Fetch Logs Triggered': props<{ projectId: number; filters: EventFilters }>(),
    'Fetch Logs Success': props<{ response: EventsResponse }>(),
    'Fetch Logs Failure': props<{ error: string }>(),

    'Delete Log Attributions Triggered': props<{
      projectId: number;
      items: EventAttributionRef[];
    }>(),
    'Delete Log Attributions Success': props<{ items: EventAttributionRef[] }>(),
    'Delete Log Attributions Failure': props<{ error: string }>(),

    'Logs Cleared': emptyProps(),
  },
});
