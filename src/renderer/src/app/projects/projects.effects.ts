import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Router } from '@angular/router';
import { catchError, map, of, switchMap, tap } from 'rxjs';

import { ProjectsActions } from './projects.actions';
import { ProjectsService } from './projects.service';

function errMsg(e: unknown): string {
  if (typeof e === 'object' && e && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

export const loadList$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.loadList),
      switchMap(() =>
        svc.list().pipe(
          map((r) => ProjectsActions.loadListSuccess({ projects: r.projects })),
          catchError((e) => of(ProjectsActions.loadListFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const create$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.create),
      switchMap(({ name }) =>
        svc.create(name).pipe(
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

export const loadDetails$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.loadDetails),
      switchMap(({ projectId }) =>
        svc.get(projectId).pipe(
          map((details) => ProjectsActions.loadDetailsSuccess({ details })),
          catchError((e) => of(ProjectsActions.loadDetailsFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const deleteProject$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.deleteProject),
      switchMap(({ projectId }) =>
        svc.delete(projectId).pipe(
          map(() => ProjectsActions.deleteProjectSuccess({ projectId })),
          catchError((e) => of(ProjectsActions.deleteProjectFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const addDirectory$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.addDirectory),
      switchMap(({ projectId, path }) =>
        svc.addDirectory(projectId, path).pipe(
          map((r) => ProjectsActions.addDirectorySuccess({ projectId, directory: r.directory })),
          catchError((e) => of(ProjectsActions.addDirectoryFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const removeDirectory$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.removeDirectory),
      switchMap(({ projectId, directoryId }) =>
        svc.removeDirectory(projectId, directoryId).pipe(
          map(() => ProjectsActions.removeDirectorySuccess({ projectId, directoryId })),
          catchError((e) => of(ProjectsActions.removeDirectoryFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const addRepo$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.addRepo),
      switchMap(({ projectId, path }) =>
        svc.addRepo(projectId, path).pipe(
          map((r) => ProjectsActions.addRepoSuccess({ projectId, repo: r.repo })),
          catchError((e) => of(ProjectsActions.addRepoFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const removeRepo$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.removeRepo),
      switchMap(({ projectId, repoId }) =>
        svc.removeRepo(projectId, repoId).pipe(
          map(() => ProjectsActions.removeRepoSuccess({ projectId, repoId })),
          catchError((e) => of(ProjectsActions.removeRepoFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const addBrowserProfile$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.addBrowserProfile),
      switchMap(({ projectId, name, path }) =>
        svc.addBrowserProfile(projectId, name, path).pipe(
          map((profile) => ProjectsActions.addBrowserProfileSuccess({ projectId, profile })),
          catchError((e) => of(ProjectsActions.addBrowserProfileFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const removeBrowserProfile$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.removeBrowserProfile),
      switchMap(({ projectId, projectBrowserProfileId }) =>
        svc.removeBrowserProfile(projectId, projectBrowserProfileId).pipe(
          map(() =>
            ProjectsActions.removeBrowserProfileSuccess({ projectId, projectBrowserProfileId }),
          ),
          catchError((e) =>
            of(ProjectsActions.removeBrowserProfileFailure({ error: errMsg(e) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const addUrlRule$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.addUrlRule),
      switchMap(({ projectId, projectBrowserProfileId, pattern, match_type }) =>
        svc.addUrlRule(projectId, projectBrowserProfileId, pattern, match_type).pipe(
          map((r) =>
            ProjectsActions.addUrlRuleSuccess({
              projectId,
              projectBrowserProfileId,
              url_rule: r.url_rule,
            }),
          ),
          catchError((e) => of(ProjectsActions.addUrlRuleFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const removeUrlRule$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.removeUrlRule),
      switchMap(({ projectId, projectBrowserProfileId, urlRuleId }) =>
        svc.removeUrlRule(projectId, urlRuleId).pipe(
          map(() =>
            ProjectsActions.removeUrlRuleSuccess({
              projectId,
              projectBrowserProfileId,
              urlRuleId,
            }),
          ),
          catchError((e) => of(ProjectsActions.removeUrlRuleFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const loadLogs$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.loadLogs),
      switchMap(({ projectId, filters }) =>
        svc.logs(projectId, filters).pipe(
          map((response) => ProjectsActions.loadLogsSuccess({ response })),
          catchError((e) => of(ProjectsActions.loadLogsFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const deleteLogAttribution$ = createEffect(
  (actions$ = inject(Actions), svc = inject(ProjectsService)) =>
    actions$.pipe(
      ofType(ProjectsActions.deleteLogAttribution),
      switchMap(({ projectId, id, kind }) =>
        svc.deleteLogAttribution(projectId, id, kind).pipe(
          map(() => ProjectsActions.deleteLogAttributionSuccess({ id, kind })),
          catchError((e) =>
            of(ProjectsActions.deleteLogAttributionFailure({ error: errMsg(e) })),
          ),
        ),
      ),
    ),
  { functional: true },
);
