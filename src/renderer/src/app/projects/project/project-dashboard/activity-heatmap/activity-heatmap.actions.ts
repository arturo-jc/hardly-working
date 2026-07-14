import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { DailyActivityTotal } from '@shared/types/activity-period';

export const ActivityHeatmapActions = createActionGroup({
  source: 'Activity Heatmap',
  events: {
    'Fetch Daily Totals Triggered': props<{
      projectId: number;
      start: string;
      end: string;
    }>(),
    'Fetch Daily Totals Success': props<{ totals: DailyActivityTotal[] }>(),
    'Fetch Daily Totals Failure': props<{ error: string }>(),

    'Activity Heatmap Cleared': emptyProps(),
  },
});
