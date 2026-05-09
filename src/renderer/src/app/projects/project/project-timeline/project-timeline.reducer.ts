import { createFeature, createReducer, on } from '@ngrx/store';

import { TimelineActions } from './project-timeline.actions';
import type { ActivityPeriod } from '@shared/types/activity-period';

export type TimelineState = {
  activityPeriods: ActivityPeriod[];
  loading: boolean;
  error: string | null;
};

const initialState: TimelineState = {
  activityPeriods: [],
  loading: false,
  error: null,
};

export const timelineFeature = createFeature({
  name: 'timeline',
  reducer: createReducer(
    initialState,

    on(TimelineActions.fetchActivityPeriodsTriggered, (s) => ({
      ...s,
      loading: true,
      error: null,
    })),
    on(TimelineActions.fetchActivityPeriodsSuccess, (s, { periods }) => ({
      ...s,
      loading: false,
      activityPeriods: periods,
    })),
    on(TimelineActions.fetchActivityPeriodsFailure, (s, { error }) => ({
      ...s,
      loading: false,
      error,
    })),

    on(TimelineActions.timelineCleared, () => initialState),
  ),
});
