import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { ActivityPeriod } from '@shared/types/activity-period';

export const TimelineWeekActions = createActionGroup({
  source: 'Timeline Week',
  events: {
    'Fetch Activity Periods Triggered': props<{
      projectId: number;
      start: string;
      end: string;
    }>(),
    'Fetch Activity Periods Success': props<{ periods: ActivityPeriod[] }>(),
    'Fetch Activity Periods Failure': props<{ error: string }>(),

    'Timeline Week Cleared': emptyProps(),
  },
});
