import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, filter, from, map, of, switchMap, takeUntil } from 'rxjs';

import { DashboardActions, type DashboardPeriodKey } from './project-dashboard.actions';
import { ProjectsActions } from '../../projects.actions';
import { errMsg } from '../../../shared/err-msg';
import { createOnProjectRouteEffect } from '../../../shared/on-project-route-effect';

function startOfLocalDay(d: Date): Date {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
}

function startOfLocalWeek(d: Date): Date {
  const r = startOfLocalDay(d);
  const day = r.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  r.setDate(r.getDate() + offset);
  return r;
}

function startOfLocalMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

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
          from(window.api.activityPeriods.totalDuration(projectId, start, end)).pipe(
            map(({ totalSeconds }) =>
              DashboardActions.fetchPeriodTotalSuccess({ period, totalSeconds }),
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

export const fetchThisMonth$ = createFetchPeriodTotalEffect('thisMonth');
export const fetchThisWeek$ = createFetchPeriodTotalEffect('thisWeek');
export const fetchLifetime$ = createFetchPeriodTotalEffect('lifetime');

export const fanOutOnDashboardEntered$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(DashboardActions.dashboardEntered),
      switchMap(({ projectId }) => {
        const now = new Date();
        const end = now.toISOString();
        const monthStart = startOfLocalMonth(now).toISOString();
        const weekStart = startOfLocalWeek(now).toISOString();
        return of(
          DashboardActions.fetchPeriodTotalTriggered({
            projectId,
            period: 'thisMonth',
            start: monthStart,
            end,
          }),
          DashboardActions.fetchPeriodTotalTriggered({
            projectId,
            period: 'thisWeek',
            start: weekStart,
            end,
          }),
          DashboardActions.fetchPeriodTotalTriggered({
            projectId,
            period: 'lifetime',
            start: null,
            end,
          }),
        );
      }),
    ),
  { functional: true },
);

export const syncDashboardOnNavigate$ = createOnProjectRouteEffect({
  matchUrl: (url) => /^\/projects\/\d+(?:\?|$)/.test(url),
  onEnter: (projectId) => DashboardActions.dashboardEntered({ projectId }),
  onLeave: () => DashboardActions.dashboardCleared(),
});
