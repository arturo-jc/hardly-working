import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { DayCount, EventKind } from '@shared/types/event';

export const ActivityHeatmapActions = createActionGroup({
  source: 'Activity Heatmap',
  events: {
    'Fetch Day Counts Triggered': props<{
      projectId: number;
      start: string;
      end: string;
    }>(),
    'Fetch Day Counts Success': props<{ dayCounts: DayCount[] }>(),
    'Fetch Day Counts Failure': props<{ error: string }>(),

    'Kinds Changed': props<{ kinds: EventKind[] }>(),

    'Activity Heatmap Cleared': emptyProps(),
  },
});
