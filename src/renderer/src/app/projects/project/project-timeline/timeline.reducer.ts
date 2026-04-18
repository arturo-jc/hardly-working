import { createFeature, createReducer, on } from '@ngrx/store';

import { TimelineActions } from './timeline.actions';
import type { ActivityPeriod } from '@shared/ipc';

export type TimelineState = {
  projectId: number | null;
  activityPeriods: ActivityPeriod[];
  loading: boolean;
  error: string | null;
};

const initialState: TimelineState = {
  projectId: null,
  activityPeriods: [],
  loading: false,
  error: null,
};

export const timelineFeature = createFeature({
  name: 'timeline',
  reducer: createReducer(
    initialState,

    on(TimelineActions.fetchActivityPeriodsTriggered, (_s, { projectId }) => ({
      ...initialState,
      projectId,
      loading: true,
    })),
    on(TimelineActions.fetchActivityPeriodsSuccess, (s, { projectId, periods }) => {
      if (s.projectId !== projectId) return s;
      return { ...s, loading: false, activityPeriods: periods };
    }),
    on(TimelineActions.fetchActivityPeriodsFailure, (s, { projectId, error }) => {
      if (s.projectId !== projectId) return s;
      return { ...s, loading: false, error };
    }),

    on(TimelineActions.timelineCleared, () => initialState),
  ),
});
