import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, from, map, of, switchMap, takeUntil } from 'rxjs';

import { ActivityHeatmapActions } from './activity-heatmap.actions';
import { DashboardActions } from '../project-dashboard.actions';
import { ProjectsActions } from '../../../projects.actions';
import { errMsg } from '../../../../shared/err-msg';

// Trailing 365 days, anchored to the moment dashboardEntered fired.
function trailingYearWindow(): { start: string; end: string } {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 364);
  return { start: start.toISOString(), end: end.toISOString() };
}

export const fetchOnDashboardEntered$ = createEffect(
  (actions$ = inject(Actions)) =>
    { return actions$.pipe(
      ofType(DashboardActions.dashboardEntered),
      map(({ projectId }) => {
        const { start, end } = trailingYearWindow();
        return ActivityHeatmapActions.fetchDayCountsTriggered({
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

export const fetchDayCounts$ = createEffect(
  (actions$ = inject(Actions)) => {
    const cancel$ = actions$.pipe(
      ofType(
        ActivityHeatmapActions.activityHeatmapCleared,
        ProjectsActions.deleteProjectSuccess,
      ),
    );
    return actions$.pipe(
      ofType(ActivityHeatmapActions.fetchDayCountsTriggered),
      switchMap(({ projectId, start, end }) =>
        from(window.api.events.dayCounts(projectId, { start, end })).pipe(
          map((dayCounts) =>
            ActivityHeatmapActions.fetchDayCountsSuccess({ dayCounts }),
          ),
          catchError((e) =>
            of(
              ActivityHeatmapActions.fetchDayCountsFailure({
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
