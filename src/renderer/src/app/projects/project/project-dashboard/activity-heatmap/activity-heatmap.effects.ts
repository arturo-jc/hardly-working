import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, from, map, of, switchMap, takeUntil } from 'rxjs';

import { ActivityHeatmapActions } from './activity-heatmap.actions';
import { DashboardActions } from '../project-dashboard.actions';
import { ProjectsActions } from '../../../projects.actions';
import { errMsg } from '../../../../shared/err-msg';

// Twelve displayed local calendar months, matching CalHeatmap's domain range.
function heatmapWindow(): { start: string; end: string } {
  const end = new Date();
  const start = new Date(end.getFullYear(), end.getMonth() - 11, 1);
  return { start: start.toISOString(), end: end.toISOString() };
}

export const fetchOnDashboardEntered$ = createEffect(
  (actions$ = inject(Actions)) =>
    { return actions$.pipe(
      ofType(DashboardActions.dashboardEntered),
      map(({ projectId }) => {
        const { start, end } = heatmapWindow();
        return ActivityHeatmapActions.fetchDailyTotalsTriggered({
          projectId,
          start,
          end,
        });
      }),
    ) },
  { functional: true },
);

export const clearOnDashboardCleared$ = createEffect(
  (actions$ = inject(Actions)) =>
    { return actions$.pipe(
      ofType(DashboardActions.dashboardCleared),
      map(() => ActivityHeatmapActions.activityHeatmapCleared()),
    ) },
  { functional: true },
);

export const fetchDailyTotals$ = createEffect(
  (actions$ = inject(Actions)) => {
    const cancel$ = actions$.pipe(
      ofType(
        ActivityHeatmapActions.activityHeatmapCleared,
        ProjectsActions.deleteProjectSuccess,
      ),
    );
    return actions$.pipe(
      ofType(ActivityHeatmapActions.fetchDailyTotalsTriggered),
      switchMap(({ projectId, start, end }) =>
        from(window.api.activityPeriods.dailyTotals(projectId, start, end)).pipe(
          map(({ totals }) =>
            ActivityHeatmapActions.fetchDailyTotalsSuccess({ totals }),
          ),
          catchError((e) =>
            of(
              ActivityHeatmapActions.fetchDailyTotalsFailure({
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
