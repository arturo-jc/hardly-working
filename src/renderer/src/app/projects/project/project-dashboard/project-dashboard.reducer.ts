import { createFeature, createReducer, on } from '@ngrx/store';

import { DashboardActions, type DashboardPeriodKey } from './project-dashboard.actions';
import { ProjectsActions } from '../../projects.actions';

export type PeriodSlice = {
  totalSeconds: number | null;
  loading: boolean;
  error: string | null;
};

export type DashboardState = Record<DashboardPeriodKey, PeriodSlice>;

const emptySlice: PeriodSlice = {
  totalSeconds: null,
  loading: false,
  error: null,
};

const initialState: DashboardState = {
  thisMonth: emptySlice,
  thisWeek: emptySlice,
  lifetime: emptySlice,
};

export const dashboardFeature = createFeature({
  name: 'dashboard',
  reducer: createReducer(
    initialState,

    on(DashboardActions.fetchPeriodTotalTriggered, (s, { period }) => ({
      ...s,
      [period]: { ...s[period], loading: true, error: null },
    })),
    on(DashboardActions.fetchPeriodTotalSuccess, (s, { period, totalSeconds }) => ({
      ...s,
      [period]: { totalSeconds, loading: false, error: null },
    })),
    on(DashboardActions.fetchPeriodTotalFailure, (s, { period, error }) => ({
      ...s,
      [period]: { ...s[period], loading: false, error },
    })),

    on(DashboardActions.dashboardCleared, () => initialState),
    on(ProjectsActions.deleteProjectSuccess, () => initialState),
  ),
});
