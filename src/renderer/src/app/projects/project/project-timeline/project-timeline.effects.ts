import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, from, map, of, switchMap, takeUntil } from 'rxjs';

import { TimelineActions } from './project-timeline.actions';
import { ProjectsActions } from '../../projects.actions';
import { errMsg } from '../../../shared/err-msg';
import { createOnProjectRouteEffect } from '../../../shared/on-project-route-effect';

export const fetchActivityPeriods$ = createEffect(
  (actions$ = inject(Actions)) => {
    const cancel$ = actions$.pipe(
      ofType(TimelineActions.timelineCleared, ProjectsActions.deleteProjectSuccess),
    );
    return actions$.pipe(
      ofType(TimelineActions.fetchActivityPeriodsTriggered),
      switchMap(({ projectId, start, end }) =>
        from(window.api.activityPeriods.resolve(projectId, start, end)).pipe(
          map((r) => TimelineActions.fetchActivityPeriodsSuccess({ periods: r.periods })),
          catchError((e) =>
            of(TimelineActions.fetchActivityPeriodsFailure({ error: errMsg(e) })),
          ),
          takeUntil(cancel$),
        ),
      ),
    );
  },
  { functional: true },
);

export const clearTimelineOnNavigate$ = createOnProjectRouteEffect({
  onEnter: () => TimelineActions.timelineCleared(),
  onLeave: () => TimelineActions.timelineCleared(),
});
