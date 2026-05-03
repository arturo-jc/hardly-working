import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, from, map, of, switchMap, takeUntil } from 'rxjs';

import { LogsActions } from './project-logs.actions';
import { ProjectsActions } from '../../projects.actions';
import { errMsg } from '../../../shared/err-msg';
import { createOnProjectRouteEffect } from '../../../shared/on-project-route-effect';

export const fetchLogs$ = createEffect(
  (actions$ = inject(Actions)) => {
    const cancel$ = actions$.pipe(
      ofType(LogsActions.logsCleared, ProjectsActions.deleteProjectSuccess),
    );
    return actions$.pipe(
      ofType(LogsActions.fetchLogsTriggered),
      switchMap(({ projectId, filters }) =>
        from(window.api.events.query(projectId, filters)).pipe(
          map((response) => LogsActions.fetchLogsSuccess({ response })),
          catchError((e) => of(LogsActions.fetchLogsFailure({ error: errMsg(e) }))),
          takeUntil(cancel$),
        ),
      ),
    );
  },
  { functional: true },
);

export const deleteLogAttributions$ = createEffect(
  (actions$ = inject(Actions)) => {
    const cancel$ = actions$.pipe(
      ofType(
        LogsActions.logsCleared,
        LogsActions.fetchLogsTriggered,
        ProjectsActions.deleteProjectSuccess,
      ),
    );
    return actions$.pipe(
      ofType(LogsActions.deleteLogAttributionsTriggered),
      switchMap(({ projectId, items }) =>
        from(window.api.events.deleteAttributions(projectId, items)).pipe(
          map(() => LogsActions.deleteLogAttributionsSuccess({ items })),
          catchError((e) =>
            of(LogsActions.deleteLogAttributionsFailure({ error: errMsg(e) })),
          ),
          takeUntil(cancel$),
        ),
      ),
    );
  },
  { functional: true },
);

export const syncLogsOnNavigate$ = createOnProjectRouteEffect({
  matchUrl: (url) => /\/logs(?:\?|$)/.test(url),
  onEnter: (projectId) =>
    LogsActions.fetchLogsTriggered({
      projectId,
      filters: { page: 1, pageSize: 50 },
    }),
  onLeave: () => LogsActions.logsCleared(),
});
