import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, from, map, of, switchMap, takeUntil } from 'rxjs';

import { TimelineWeekActions } from './timeline-week.actions';
import { ProjectsActions } from '../../../projects.actions';
import { errMsg } from '../../../../shared/err-msg';
import { createOnProjectRouteEffect } from '../../../../shared/on-project-route-effect';

export const fetchTimelineWeek$ = createEffect(
  (actions$ = inject(Actions)) => {
    const cancel$ = actions$.pipe(
      ofType(
        TimelineWeekActions.timelineWeekCleared,
        ProjectsActions.deleteProjectSuccess,
      ),
    );
    return actions$.pipe(
      ofType(TimelineWeekActions.fetchActivityPeriodsTriggered),
      switchMap(({ projectId, start, end }) =>
        from(window.api.activityPeriods.resolve(projectId, start, end)).pipe(
          map((r) =>
            TimelineWeekActions.fetchActivityPeriodsSuccess({ periods: r.periods }),
          ),
          catchError((e) =>
            of(TimelineWeekActions.fetchActivityPeriodsFailure({ error: errMsg(e) })),
          ),
          takeUntil(cancel$),
        ),
      ),
    );
  },
  { functional: true },
);

export const clearTimelineWeekOnNavigate$ = createOnProjectRouteEffect({
  onEnter: () => TimelineWeekActions.timelineWeekCleared(),
  onLeave: () => TimelineWeekActions.timelineWeekCleared(),
});
