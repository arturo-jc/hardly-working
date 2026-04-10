import { createActionGroup, props } from '@ngrx/store';

import type { LogFilters, LogResponse } from './log.service';

export const LogActions = createActionGroup({
  source: 'Log',
  events: {
    Load: props<{ filters: LogFilters }>(),
    'Load Success': props<{ response: LogResponse }>(),
    'Load Failure': props<{ error: string }>(),
  },
});
