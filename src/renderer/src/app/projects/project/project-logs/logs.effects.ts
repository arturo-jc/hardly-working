import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { getRouterSelectors, routerNavigatedAction } from '@ngrx/router-store';
import { concatLatestFrom } from '@ngrx/operators';
import { catchError, distinctUntilChanged, from, map, of, switchMap } from 'rxjs';

import { LogsActions } from './logs.actions';
import { errMsg } from '../../../shared/err-msg';

const { selectRouteParam, selectUrl } = getRouterSelectors();

export const fetchLogs$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(LogsActions.fetchLogsTriggered),
      switchMap(({ projectId, filters }) =>
        from(window.api.events.query(projectId, filters)).pipe(
          map((response) => LogsActions.fetchLogsSuccess({ projectId, response })),
          catchError((e) =>
            of(LogsActions.fetchLogsFailure({ projectId, error: errMsg(e) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const deleteLogAttributions$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(LogsActions.deleteLogAttributionsTriggered),
      switchMap(({ projectId, items }) =>
        from(window.api.events.deleteAttributions(projectId, items)).pipe(
          map(() => LogsActions.deleteLogAttributionsSuccess({ projectId, items })),
          catchError((e) =>
            of(LogsActions.deleteLogAttributionsFailure({ projectId, error: errMsg(e) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const syncLogsOnNavigate$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(routerNavigatedAction),
      concatLatestFrom(() => [
        store.select(selectRouteParam('projectId')),
        store.select(selectUrl),
      ]),
      map(([, id, url]) => ({
        projectId: id != null ? Number(id) : null,
        onLogs: id != null && /\/logs$/.test(url ?? ''),
      })),
      distinctUntilChanged((a, b) => a.projectId === b.projectId && a.onLogs === b.onLogs),
      map(({ projectId, onLogs }) =>
        onLogs && projectId !== null
          ? LogsActions.fetchLogsTriggered({
              projectId,
              filters: { page: 1, pageSize: 50 },
            })
          : LogsActions.logsCleared(),
      ),
    ),
  { functional: true },
);
