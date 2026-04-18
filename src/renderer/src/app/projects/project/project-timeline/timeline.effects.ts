import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { getRouterSelectors, routerNavigatedAction } from '@ngrx/router-store';
import { concatLatestFrom } from '@ngrx/operators';
import { catchError, distinctUntilChanged, from, map, of, switchMap } from 'rxjs';

import { TimelineActions } from './timeline.actions';
import { errMsg } from '../../../shared/err-msg';

const { selectRouteParam } = getRouterSelectors();

export const fetchActivityPeriods$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(TimelineActions.fetchActivityPeriodsTriggered),
      switchMap(({ projectId, start, end }) =>
        from(window.api.activityPeriods.resolve(projectId, start, end)).pipe(
          map((r) =>
            TimelineActions.fetchActivityPeriodsSuccess({
              projectId,
              periods: r.periods,
            }),
          ),
          catchError((e) =>
            of(
              TimelineActions.fetchActivityPeriodsFailure({
                projectId,
                error: errMsg(e),
              }),
            ),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const clearTimelineOnNavigate$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(routerNavigatedAction),
      concatLatestFrom(() => store.select(selectRouteParam('projectId'))),
      map(([, id]) => (id != null ? Number(id) : null)),
      distinctUntilChanged(),
      map(() => TimelineActions.timelineCleared()),
    ),
  { functional: true },
);
