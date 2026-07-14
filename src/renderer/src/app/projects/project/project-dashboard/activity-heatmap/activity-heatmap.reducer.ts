import { createFeature, createReducer, on } from '@ngrx/store';
import type { DailyActivityTotal } from '@shared/types/activity-period';

import { ActivityHeatmapActions } from './activity-heatmap.actions';
import { ProjectsActions } from '../../../projects.actions';

export type ActivityHeatmapState = {
  totals: DailyActivityTotal[];
  loading: boolean;
  error: string | null;
};

const initialState: ActivityHeatmapState = {
  totals: [],
  loading: false,
  error: null,
};

export const activityHeatmapFeature = createFeature({
  name: 'activityHeatmap',
  reducer: createReducer(
    initialState,

    on(ActivityHeatmapActions.fetchDailyTotalsTriggered, (s): ActivityHeatmapState => ({
      ...s,
      loading: true,
      error: null,
    })),
    on(ActivityHeatmapActions.fetchDailyTotalsSuccess, (s, { totals }): ActivityHeatmapState => ({
      ...s,
      totals,
      loading: false,
      error: null,
    })),
    on(ActivityHeatmapActions.fetchDailyTotalsFailure, (s, { error }): ActivityHeatmapState => ({
      ...s,
      loading: false,
      error,
    })),
    on(ActivityHeatmapActions.activityHeatmapCleared, (): ActivityHeatmapState => initialState),
    on(ProjectsActions.deleteProjectSuccess, (): ActivityHeatmapState => initialState),
  ),
});
