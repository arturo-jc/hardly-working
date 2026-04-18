import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { ActivityPeriod } from '@shared/ipc';

export const TimelineActions = createActionGroup({
  source: 'Timeline',
  events: {
    'Fetch Activity Periods Triggered': props<{
      projectId: number;
      start: string;
      end: string;
    }>(),
    'Fetch Activity Periods Success': props<{
      projectId: number;
      periods: ActivityPeriod[];
    }>(),
    'Fetch Activity Periods Failure': props<{
      projectId: number;
      error: string;
    }>(),

    'Timeline Cleared': emptyProps(),
  },
});
