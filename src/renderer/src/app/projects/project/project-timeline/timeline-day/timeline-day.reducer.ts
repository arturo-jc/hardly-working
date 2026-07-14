import { createFeature, createReducer, on } from '@ngrx/store';

import { TimelineDayActions } from './timeline-day.actions';
import type { ActivityPeriod } from '@shared/types/activity-period';

export type TimelineDayState = {
  activityPeriods: ActivityPeriod[];
  loading: boolean;
  error: string | null;
};

const initialState: TimelineDayState = {
  activityPeriods: [],
  loading: false,
  error: null,
};

export const timelineDayFeature = createFeature({
  name: 'timelineDay',
  reducer: createReducer(
    initialState,

    on(TimelineDayActions.fetchActivityPeriodsTriggered, (s): TimelineDayState => ({
      ...s,
      loading: true,
      error: null,
    })),
    on(TimelineDayActions.fetchActivityPeriodsSuccess, (s, { periods }): TimelineDayState => ({
      ...s,
      loading: false,
      activityPeriods: periods,
    })),
    on(TimelineDayActions.fetchActivityPeriodsFailure, (s, { error }): TimelineDayState => ({
      ...s,
      loading: false,
      error,
    })),

    on(TimelineDayActions.timelineDayCleared, (): TimelineDayState => initialState),
  ),
});
