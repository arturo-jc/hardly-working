import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { getRouterSelectors, routerNavigatedAction } from '@ngrx/router-store';
import { concatLatestFrom } from '@ngrx/operators';
import { catchError, distinctUntilChanged, from, map, of, switchMap } from 'rxjs';

import { ProjectActions } from './project.actions';
import { errMsg } from '../../shared/err-msg';

const { selectRouteParam } = getRouterSelectors();

export const fetchProject$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectActions.fetchProjectTriggered),
      switchMap(({ projectId }) =>
        from(window.api.projects.get(projectId)).pipe(
          map((project) => ProjectActions.fetchProjectSuccess({ projectId, project })),
          catchError((e) =>
            of(ProjectActions.fetchProjectFailure({ projectId, error: errMsg(e) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const updateProject$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectActions.updateProjectTriggered),
      switchMap(({ projectId, patch }) =>
        from(window.api.projects.update(projectId, patch)).pipe(
          map((project) => ProjectActions.updateProjectSuccess({ projectId, project })),
          catchError((e) =>
            of(ProjectActions.updateProjectFailure({ projectId, error: errMsg(e) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const syncProjectOnNavigate$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(routerNavigatedAction),
      concatLatestFrom(() => store.select(selectRouteParam('projectId'))),
      map(([, id]) => (id != null ? Number(id) : null)),
      distinctUntilChanged(),
      map((projectId) =>
        projectId !== null
          ? ProjectActions.fetchProjectTriggered({ projectId })
          : ProjectActions.projectCleared(),
      ),
    ),
  { functional: true },
);
