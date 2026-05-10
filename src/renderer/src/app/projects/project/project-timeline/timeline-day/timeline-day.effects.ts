import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, from, map, of, switchMap, takeUntil } from 'rxjs';

import { TimelineDayActions } from './timeline-day.actions';
import { ProjectsActions } from '../../../projects.actions';
import { errMsg } from '../../../../shared/err-msg';
import { createOnProjectRouteEffect } from '../../../../shared/on-project-route-effect';

export const fetchTimelineDay$ = createEffect(
  (actions$ = inject(Actions)) => {
    const cancel$ = actions$.pipe(
      ofType(
        TimelineDayActions.timelineDayCleared,
        ProjectsActions.deleteProjectSuccess,
      ),
    );
    return actions$.pipe(
      ofType(TimelineDayActions.fetchActivityPeriodsTriggered),
      switchMap(({ projectId, start, end }) =>
        from(
          window.api.activityPeriods.resolve(projectId, start, end, {
            includeEvents: true,
          }),
        ).pipe(
          map((r) =>
            TimelineDayActions.fetchActivityPeriodsSuccess({ periods: r.periods }),
          ),
          catchError((e) =>
            of(TimelineDayActions.fetchActivityPeriodsFailure({ error: errMsg(e) })),
          ),
          takeUntil(cancel$),
        ),
      ),
    );
  },
  { functional: true },
);

export const clearTimelineDayOnNavigate$ = createOnProjectRouteEffect({
  onEnter: () => TimelineDayActions.timelineDayCleared(),
  onLeave: () => TimelineDayActions.timelineDayCleared(),
});
