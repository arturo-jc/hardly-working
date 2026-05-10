import { createFeature, createReducer, on } from '@ngrx/store';

import { TimelineWeekActions } from './timeline-week.actions';
import type { ActivityPeriod } from '@shared/types/activity-period';

export type TimelineWeekState = {
  activityPeriods: ActivityPeriod[];
  loading: boolean;
  error: string | null;
};

const initialState: TimelineWeekState = {
  activityPeriods: [],
  loading: false,
  error: null,
};

export const timelineWeekFeature = createFeature({
  name: 'timelineWeek',
  reducer: createReducer(
    initialState,

    on(TimelineWeekActions.fetchActivityPeriodsTriggered, (s) => ({
      ...s,
      loading: true,
      error: null,
    })),
    on(TimelineWeekActions.fetchActivityPeriodsSuccess, (s, { periods }) => ({
      ...s,
      loading: false,
      activityPeriods: periods,
    })),
    on(TimelineWeekActions.fetchActivityPeriodsFailure, (s, { error }) => ({
      ...s,
      loading: false,
      error,
    })),

    on(TimelineWeekActions.timelineWeekCleared, () => initialState),
  ),
});
