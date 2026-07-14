import { createFeature, createReducer, createSelector, on } from "@ngrx/store";

import type { ActivityPeriod } from "@shared/types/activity-period";

import {
  DashboardActions,
  type DashboardPeriodKey,
} from "./project-dashboard.actions";
import { ProjectsActions } from "../../projects.actions";
import { startOfLocalWeek } from "../../../shared/local-date";
import type { PeriodSlice } from "../../../shared/activity-summary";

export type { PeriodSlice } from "../../../shared/activity-summary";

type WeekPeriodsSlice = {
  periods: ActivityPeriod[] | null;
  loading: boolean;
  error: string | null;
};

type LatestActivitySlice = {
  period: ActivityPeriod | null;
  loading: boolean;
  error: string | null;
};

export type DashboardState = Record<DashboardPeriodKey, PeriodSlice> & {
  thisWeek: WeekPeriodsSlice;
  latestActivity: LatestActivitySlice;
};

const emptyTotalSlice: PeriodSlice = {
  totalSeconds: null,
  loading: false,
  error: null,
};

const emptyWeekSlice: WeekPeriodsSlice = {
  periods: null,
  loading: false,
  error: null,
};

const initialState: DashboardState = {
  thisMonth: emptyTotalSlice,
  lifetime: emptyTotalSlice,
  thisWeek: emptyWeekSlice,
  latestActivity: { period: null, loading: false, error: null },
};

export const dashboardFeature = createFeature({
  name: "dashboard",
  reducer: createReducer(
    initialState,

    on(
      DashboardActions.fetchPeriodTotalTriggered,
      (s, { period }): DashboardState => ({
        ...s,
        [period]: { ...s[period], loading: true, error: null },
      }),
    ),
    on(
      DashboardActions.fetchPeriodTotalSuccess,
      (s, { period, totalSeconds }): DashboardState => ({
        ...s,
        [period]: { totalSeconds, loading: false, error: null },
      }),
    ),
    on(
      DashboardActions.fetchPeriodTotalFailure,
      (s, { period, error }): DashboardState => ({
        ...s,
        [period]: { ...s[period], loading: false, error },
      }),
    ),

    on(
      DashboardActions.fetchThisWeekPeriodsTriggered,
      (s): DashboardState => ({
        ...s,
        thisWeek: { ...s.thisWeek, loading: true, error: null },
      }),
    ),
    on(
      DashboardActions.fetchThisWeekPeriodsSuccess,
      (s, { periods }): DashboardState => ({
        ...s,
        thisWeek: { periods, loading: false, error: null },
      }),
    ),
    on(
      DashboardActions.fetchThisWeekPeriodsFailure,
      (s, { error }): DashboardState => ({
        ...s,
        thisWeek: { ...s.thisWeek, loading: false, error },
      }),
    ),

    on(
      DashboardActions.fetchLatestActivityTriggered,
      (s): DashboardState => ({
        ...s,
        latestActivity: { ...s.latestActivity, loading: true, error: null },
      }),
    ),
    on(
      DashboardActions.fetchLatestActivitySuccess,
      (s, { period }): DashboardState => ({
        ...s,
        latestActivity: { period, loading: false, error: null },
      }),
    ),
    on(
      DashboardActions.fetchLatestActivityFailure,
      (s, { error }): DashboardState => ({
        ...s,
        latestActivity: { ...s.latestActivity, loading: false, error },
      }),
    ),

    on(DashboardActions.dashboardCleared, (): DashboardState => initialState),
    on(
      ProjectsActions.deleteProjectSuccess,
      (): DashboardState => initialState,
    ),
  ),
});

const WEEKDAY_LABELS = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;

export type DailyBucket = {
  day: string;
  dayLabel: string;
  totalSeconds: number;
};

function bucketPeriodsByLocalDay(periods: ActivityPeriod[]): DailyBucket[] {
  const weekStart = startOfLocalWeek(new Date());
  const boundsMs: number[] = [];
  for (let i = 0; i <= 7; i++) {
    boundsMs.push(
      new Date(
        weekStart.getFullYear(),
        weekStart.getMonth(),
        weekStart.getDate() + i,
      ).getTime(),
    );
  }
  const totals = new Array<number>(7).fill(0);
  for (const p of periods) {
    const startMs = Date.parse(p.start);
    const endMs = Date.parse(p.end);
    for (let i = 0; i < 7; i++) {
      const clipStart = Math.max(startMs, boundsMs[i]);
      const clipEnd = Math.min(endMs, boundsMs[i + 1]);
      if (clipEnd > clipStart) {
        totals[i] += (clipEnd - clipStart) / 1000;
      }
    }
  }
  return totals.map((totalSeconds, i) => ({
    day: formatLocalDate(new Date(boundsMs[i])),
    dayLabel: WEEKDAY_LABELS[i],
    totalSeconds,
  }));
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export const selectThisWeekSummary = createSelector(
  dashboardFeature.selectThisWeek,
  (slice): PeriodSlice => ({
    totalSeconds:
      slice.periods === null
        ? null
        : slice.periods.reduce((acc, p) => acc + p.durationSeconds, 0),
    loading: slice.loading,
    error: slice.error,
  }),
);

export const selectWeeklyHoursBuckets = createSelector(
  dashboardFeature.selectThisWeek,
  (slice): DailyBucket[] => bucketPeriodsByLocalDay(slice.periods ?? []),
);
