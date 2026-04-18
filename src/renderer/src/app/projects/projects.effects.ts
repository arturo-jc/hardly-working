import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Router } from '@angular/router';
import { catchError, from, map, of, switchMap, tap } from 'rxjs';

import { ProjectsActions } from './projects.actions';
import { errMsg } from '../shared/err-msg';

export const fetchProjects$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.fetchProjectsTriggered),
      switchMap(() =>
        from(window.api.projects.list()).pipe(
          map((r) => ProjectsActions.fetchProjectsSuccess({ projects: r.projects })),
          catchError((e) => of(ProjectsActions.fetchProjectsFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const create$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.createTriggered),
      switchMap(({ name }) =>
        from(window.api.projects.create(name)).pipe(
          map((r) => ProjectsActions.createSuccess({ project: r.project })),
          catchError((e) => of(ProjectsActions.createFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const createSuccessNavigate$ = createEffect(
  (actions$ = inject(Actions), router = inject(Router)) =>
    actions$.pipe(
      ofType(ProjectsActions.createSuccess),
      tap(({ project }) => router.navigate(['/projects', project.id, 'config'])),
    ),
  { functional: true, dispatch: false },
);

export const deleteProject$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.deleteProjectTriggered),
      switchMap(({ projectId }) =>
        from(window.api.projects.delete(projectId)).pipe(
          map(() => ProjectsActions.deleteProjectSuccess({ projectId })),
          catchError((e) => of(ProjectsActions.deleteProjectFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);
