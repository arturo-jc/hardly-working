import { createFeature, createReducer, createSelector, on } from '@ngrx/store';

import type { DayCount, EventKind } from '@shared/types/event';

import { ActivityHeatmapActions } from './activity-heatmap.actions';
import { ProjectsActions } from '../../../projects.actions';

export type ActivityHeatmapState = {
  dayCounts: DayCount[];
  kinds: EventKind[];
  loading: boolean;
  error: string | null;
};

const initialState: ActivityHeatmapState = {
  dayCounts: [],
  kinds: [],
  loading: false,
  error: null,
};

export const activityHeatmapFeature = createFeature({
  name: 'activityHeatmap',
  reducer: createReducer(
    initialState,

    on(ActivityHeatmapActions.fetchDayCountsTriggered, (s) => ({
      ...s,
      loading: true,
      error: null,
    })),
    on(ActivityHeatmapActions.fetchDayCountsSuccess, (s, { dayCounts }) => ({
      ...s,
      dayCounts,
      loading: false,
      error: null,
    })),
    on(ActivityHeatmapActions.fetchDayCountsFailure, (s, { error }) => ({
      ...s,
      loading: false,
      error,
    })),

    on(ActivityHeatmapActions.kindsChanged, (s, { kinds }) => ({
      ...s,
      kinds,
    })),

    on(ActivityHeatmapActions.activityHeatmapCleared, () => initialState),
    on(ProjectsActions.deleteProjectSuccess, () => initialState),
  ),
});

export type DayTotal = { date: string; value: number };

// Pivots per-(day, kind) rows into per-day totals, applying the kinds filter.
// Empty `kinds` array = include all kinds (matches project-logs filter
// semantics).
export const selectDayTotals = createSelector(
  activityHeatmapFeature.selectDayCounts,
  activityHeatmapFeature.selectKinds,
  (dayCounts, kinds): DayTotal[] => {
    const allow = kinds.length === 0 ? null : new Set(kinds);
    const totals = new Map<string, number>();
    for (const dc of dayCounts) {
      if (allow !== null && !allow.has(dc.kind)) continue;
      totals.set(dc.day, (totals.get(dc.day) ?? 0) + dc.count);
    }
    return Array.from(totals, ([date, value]) => ({ date, value }));
  },
);
