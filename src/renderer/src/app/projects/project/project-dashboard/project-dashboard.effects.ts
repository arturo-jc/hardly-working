import { inject } from "@angular/core";
import { Actions, createEffect, ofType } from "@ngrx/effects";
import { catchError, filter, from, map, of, switchMap, takeUntil } from "rxjs";

import {
  DashboardActions,
  type DashboardPeriodKey,
} from "./project-dashboard.actions";
import { ProjectsActions } from "../../projects.actions";
import { errMsg } from "../../../shared/err-msg";
import {
  startOfLocalMonth,
  startOfLocalWeek,
} from "../../../shared/local-date";
import { createOnProjectRouteEffect } from "../../../shared/on-project-route-effect";

function createFetchPeriodTotalEffect(period: DashboardPeriodKey) {
  return createEffect(
    (actions$ = inject(Actions)) => {
      const cancel$ = actions$.pipe(
        ofType(
          DashboardActions.dashboardCleared,
          ProjectsActions.deleteProjectSuccess,
        ),
      );
      return actions$.pipe(
        ofType(DashboardActions.fetchPeriodTotalTriggered),
        filter((a) => a.period === period),
        switchMap(({ projectId, start, end }) =>
          from(
            window.api.activityPeriods.totalDuration(projectId, start, end),
          ).pipe(
            map(({ totalSeconds }) =>
              DashboardActions.fetchPeriodTotalSuccess({
                period,
                totalSeconds,
              }),
            ),
            catchError((e) =>
              of(
                DashboardActions.fetchPeriodTotalFailure({
                  period,
                  error: errMsg(e),
                }),
              ),
            ),
            takeUntil(cancel$),
          ),
        ),
      );
    },
    { functional: true },
  );
}

export const fetchThisMonth$ = createFetchPeriodTotalEffect("thisMonth");
export const fetchLifetime$ = createFetchPeriodTotalEffect("lifetime");

export const fetchThisWeekPeriods$ = createEffect(
  (actions$ = inject(Actions)) => {
    const cancel$ = actions$.pipe(
      ofType(
        DashboardActions.dashboardCleared,
        ProjectsActions.deleteProjectSuccess,
      ),
    );
    return actions$.pipe(
      ofType(DashboardActions.fetchThisWeekPeriodsTriggered),
      switchMap(({ projectId, start, end }) =>
        from(window.api.activityPeriods.resolve(projectId, start, end)).pipe(
          map(({ periods }) =>
            DashboardActions.fetchThisWeekPeriodsSuccess({ periods }),
          ),
          catchError((e) =>
            of(
              DashboardActions.fetchThisWeekPeriodsFailure({
                error: errMsg(e),
              }),
            ),
          ),
          takeUntil(cancel$),
        ),
      ),
    );
  },
  { functional: true },
);

export const fetchLatestActivity$ = createEffect(
  (actions$ = inject(Actions)) => {
    const cancel$ = actions$.pipe(
      ofType(
        DashboardActions.dashboardCleared,
        ProjectsActions.deleteProjectSuccess,
      ),
    );
    return actions$.pipe(
      ofType(DashboardActions.fetchLatestActivityTriggered),
      switchMap(({ projectId }) =>
        from(window.api.activityPeriods.latest(projectId)).pipe(
          map(({ period }) =>
            DashboardActions.fetchLatestActivitySuccess({ period }),
          ),
          catchError((e) =>
            of(
              DashboardActions.fetchLatestActivityFailure({ error: errMsg(e) }),
            ),
          ),
          takeUntil(cancel$),
        ),
      ),
    );
  },
  { functional: true },
);

export const fanOutOnDashboardEntered$ = createEffect(
  (actions$ = inject(Actions)) => {
    return actions$.pipe(
      ofType(DashboardActions.dashboardEntered),
      switchMap(({ projectId }) => {
        const now = new Date();
        const end = now.toISOString();
        const monthStart = startOfLocalMonth(now).toISOString();
        const weekStart = startOfLocalWeek(now).toISOString();
        return of(
          DashboardActions.fetchPeriodTotalTriggered({
            projectId,
            period: "thisMonth",
            start: monthStart,
            end,
          }),
          DashboardActions.fetchThisWeekPeriodsTriggered({
            projectId,
            start: weekStart,
            end,
          }),
          DashboardActions.fetchPeriodTotalTriggered({
            projectId,
            period: "lifetime",
            start: null,
            end,
          }),
          DashboardActions.fetchLatestActivityTriggered({ projectId }),
        );
      }),
    );
  },
  { functional: true },
);

export const syncDashboardOnNavigate$ = createOnProjectRouteEffect({
  matchUrl: (url) => /^\/projects\/\d+(?:\?|$)/.test(url),
  onEnter: (projectId) => DashboardActions.dashboardEntered({ projectId }),
  onLeave: () => DashboardActions.dashboardCleared(),
});
