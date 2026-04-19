import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, from, map, of, switchMap, takeUntil } from 'rxjs';

import { ProjectActions } from './project.actions';
import { ProjectsActions } from '../projects.actions';
import { errMsg } from '../../shared/err-msg';
import { createOnProjectRouteEffect } from '../../shared/on-project-route-effect';

export const fetchProject$ = createEffect(
  (actions$ = inject(Actions)) => {
    const cancel$ = actions$.pipe(
      ofType(ProjectActions.projectCleared, ProjectsActions.deleteProjectSuccess),
    );
    return actions$.pipe(
      ofType(ProjectActions.fetchProjectTriggered),
      switchMap(({ projectId }) =>
        from(window.api.projects.get(projectId)).pipe(
          map((project) => ProjectActions.fetchProjectSuccess({ project })),
          catchError((e) => of(ProjectActions.fetchProjectFailure({ error: errMsg(e) }))),
          takeUntil(cancel$),
        ),
      ),
    );
  },
  { functional: true },
);

export const updateProject$ = createEffect(
  (actions$ = inject(Actions)) => {
    const cancel$ = actions$.pipe(
      ofType(
        ProjectActions.projectCleared,
        ProjectActions.fetchProjectTriggered,
        ProjectsActions.deleteProjectSuccess,
      ),
    );
    return actions$.pipe(
      ofType(ProjectActions.updateProjectTriggered),
      switchMap(({ projectId, patch }) =>
        from(window.api.projects.update(projectId, patch)).pipe(
          map((project) => ProjectActions.updateProjectSuccess({ project })),
          catchError((e) => of(ProjectActions.updateProjectFailure({ error: errMsg(e) }))),
          takeUntil(cancel$),
        ),
      ),
    );
  },
  { functional: true },
);

export const syncProjectOnNavigate$ = createOnProjectRouteEffect({
  onEnter: (projectId) => ProjectActions.fetchProjectTriggered({ projectId }),
  onLeave: () => ProjectActions.projectCleared(),
});
