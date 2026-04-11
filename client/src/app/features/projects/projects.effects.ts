import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Router } from '@angular/router';
import { catchError, map, of, switchMap, tap } from 'rxjs';

import { ProjectsActions } from './projects.actions';
import { ProjectsService } from './projects.service';

function errMsg(e: unknown): string {
  if (typeof e === 'object' && e && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

@Injectable()
export class ProjectsEffects {
  private actions$ = inject(Actions);
  private svc = inject(ProjectsService);
  private router = inject(Router);

  loadList$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.loadList),
      switchMap(() =>
        this.svc.list().pipe(
          map((r) => ProjectsActions.loadListSuccess({ projects: r.projects })),
          catchError((e) => of(ProjectsActions.loadListFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  );

  create$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.create),
      switchMap(({ name }) =>
        this.svc.create(name).pipe(
          map((r) => ProjectsActions.createSuccess({ project: r.project })),
          catchError((e) => of(ProjectsActions.createFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  );

  // After create, navigate to the new project's config page.
  createSuccessNavigate$ = createEffect(
    () =>
      this.actions$.pipe(
        ofType(ProjectsActions.createSuccess),
        tap(({ project }) => this.router.navigate(['/projects', project.id, 'config'])),
      ),
    { dispatch: false },
  );

  loadDetails$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.loadDetails),
      switchMap(({ projectId }) =>
        this.svc.get(projectId).pipe(
          map((details) => ProjectsActions.loadDetailsSuccess({ details })),
          catchError((e) => of(ProjectsActions.loadDetailsFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  );

  deleteProject$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.deleteProject),
      switchMap(({ projectId }) =>
        this.svc.delete(projectId).pipe(
          map(() => ProjectsActions.deleteProjectSuccess({ projectId })),
          catchError((e) => of(ProjectsActions.deleteProjectFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  );

  addDirectory$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.addDirectory),
      switchMap(({ projectId, path }) =>
        this.svc.addDirectory(projectId, path).pipe(
          map((r) => ProjectsActions.addDirectorySuccess({ projectId, directory: r.directory })),
          catchError((e) => of(ProjectsActions.addDirectoryFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  );

  removeDirectory$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.removeDirectory),
      switchMap(({ projectId, directoryId }) =>
        this.svc.removeDirectory(projectId, directoryId).pipe(
          map(() => ProjectsActions.removeDirectorySuccess({ projectId, directoryId })),
          catchError((e) => of(ProjectsActions.removeDirectoryFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  );

  addRepo$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.addRepo),
      switchMap(({ projectId, path }) =>
        this.svc.addRepo(projectId, path).pipe(
          map((r) => ProjectsActions.addRepoSuccess({ projectId, repo: r.repo })),
          catchError((e) => of(ProjectsActions.addRepoFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  );

  removeRepo$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.removeRepo),
      switchMap(({ projectId, repoId }) =>
        this.svc.removeRepo(projectId, repoId).pipe(
          map(() => ProjectsActions.removeRepoSuccess({ projectId, repoId })),
          catchError((e) => of(ProjectsActions.removeRepoFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  );

  addBrowserProfile$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.addBrowserProfile),
      switchMap(({ projectId, name, path }) =>
        this.svc.addBrowserProfile(projectId, name, path).pipe(
          map((profile) => ProjectsActions.addBrowserProfileSuccess({ projectId, profile })),
          catchError((e) => of(ProjectsActions.addBrowserProfileFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  );

  removeBrowserProfile$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.removeBrowserProfile),
      switchMap(({ projectId, projectBrowserProfileId }) =>
        this.svc.removeBrowserProfile(projectId, projectBrowserProfileId).pipe(
          map(() =>
            ProjectsActions.removeBrowserProfileSuccess({ projectId, projectBrowserProfileId }),
          ),
          catchError((e) =>
            of(ProjectsActions.removeBrowserProfileFailure({ error: errMsg(e) })),
          ),
        ),
      ),
    ),
  );

  addUrlRule$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.addUrlRule),
      switchMap(({ projectId, projectBrowserProfileId, pattern, match_type }) =>
        this.svc.addUrlRule(projectId, projectBrowserProfileId, pattern, match_type).pipe(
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
  );

  removeUrlRule$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.removeUrlRule),
      switchMap(({ projectId, projectBrowserProfileId, urlRuleId }) =>
        this.svc.removeUrlRule(projectId, urlRuleId).pipe(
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
  );

  loadLogs$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.loadLogs),
      switchMap(({ projectId, filters }) =>
        this.svc.logs(projectId, filters).pipe(
          map((response) => ProjectsActions.loadLogsSuccess({ response })),
          catchError((e) => of(ProjectsActions.loadLogsFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  );

  deleteLogAttribution$ = createEffect(() =>
    this.actions$.pipe(
      ofType(ProjectsActions.deleteLogAttribution),
      switchMap(({ projectId, id, kind }) =>
        this.svc.deleteLogAttribution(projectId, id, kind).pipe(
          map(() => ProjectsActions.deleteLogAttributionSuccess({ id, kind })),
          catchError((e) =>
            of(ProjectsActions.deleteLogAttributionFailure({ error: errMsg(e) })),
          ),
        ),
      ),
    ),
  );
}
