import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { getRouterSelectors, routerNavigatedAction } from '@ngrx/router-store';
import { concatLatestFrom } from '@ngrx/operators';
import { catchError, filter, from, map, of, switchMap, tap } from 'rxjs';

import { ProjectsActions } from './projects.actions';

const { selectRouteParam, selectUrl } = getRouterSelectors();

function errMsg(e: unknown): string {
  if (typeof e === 'object' && e && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
}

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

export const fetchProjectConfigs$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.fetchProjectConfigsTriggered),
      switchMap(({ projectId }) =>
        from(window.api.projects.get(projectId)).pipe(
          map((details) => ProjectsActions.fetchProjectConfigsSuccess({ details })),
          catchError((e) => of(ProjectsActions.fetchProjectConfigsFailure({ projectId, error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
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

export const addDirectory$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.addDirectoryTriggered),
      switchMap(({ projectId, path }) =>
        from(window.api.directories.add(projectId, path)).pipe(
          map((r) => ProjectsActions.addDirectorySuccess({ projectId, directory: r.directory })),
          catchError((e) => of(ProjectsActions.addDirectoryFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const removeDirectory$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.removeDirectoryTriggered),
      switchMap(({ projectId, directoryId }) =>
        from(window.api.directories.remove(projectId, directoryId)).pipe(
          map(() => ProjectsActions.removeDirectorySuccess({ projectId, directoryId })),
          catchError((e) => of(ProjectsActions.removeDirectoryFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const addRepo$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.addRepoTriggered),
      switchMap(({ projectId, path }) =>
        from(window.api.repos.add(projectId, path)).pipe(
          map((r) => ProjectsActions.addRepoSuccess({ projectId, repo: r.repo })),
          catchError((e) => of(ProjectsActions.addRepoFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const removeRepo$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.removeRepoTriggered),
      switchMap(({ projectId, repoId }) =>
        from(window.api.repos.remove(projectId, repoId)).pipe(
          map(() => ProjectsActions.removeRepoSuccess({ projectId, repoId })),
          catchError((e) => of(ProjectsActions.removeRepoFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const fetchBrowserProfiles$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.fetchBrowserProfilesTriggered),
      switchMap(() =>
        from(window.api.browserProfiles.list()).pipe(
          map((r) =>
            ProjectsActions.fetchBrowserProfilesSuccess({
              browser_profiles: r.browser_profiles,
            }),
          ),
          catchError((e) =>
            of(ProjectsActions.fetchBrowserProfilesFailure({ error: errMsg(e) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const discoverBrowserProfiles$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.discoverBrowserProfilesTriggered),
      switchMap(() =>
        from(window.api.browserProfiles.discover()).pipe(
          map((r) =>
            ProjectsActions.discoverBrowserProfilesSuccess({
              browser_profiles: r.browser_profiles,
            }),
          ),
          catchError((e) =>
            of(ProjectsActions.discoverBrowserProfilesFailure({ error: errMsg(e) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const addUrlRule$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.addUrlRuleTriggered),
      switchMap(({ projectId, projectBrowserProfileId, pattern, match_type }) =>
        from(window.api.urlRules.add(projectId, projectBrowserProfileId, pattern, match_type)).pipe(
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
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.removeUrlRuleTriggered),
      switchMap(({ projectId, projectBrowserProfileId, urlRuleId }) =>
        from(window.api.urlRules.remove(projectId, urlRuleId)).pipe(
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

export const fetchProjectLogs$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.fetchProjectLogsTriggered),
      switchMap(({ projectId, filters }) =>
        from(window.api.logs.query(projectId, filters)).pipe(
          map((response) => ProjectsActions.fetchProjectLogsSuccess({ response })),
          catchError((e) => of(ProjectsActions.fetchProjectLogsFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const deleteLogAttribution$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.deleteLogAttributionTriggered),
      switchMap(({ projectId, id, kind }) =>
        from(window.api.logs.deleteAttribution(projectId, id, kind)).pipe(
          map(() => ProjectsActions.deleteLogAttributionSuccess({ id, kind })),
          catchError((e) =>
            of(ProjectsActions.deleteLogAttributionFailure({ error: errMsg(e) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

// ── Route-driven fetches ──

export const fetchConfigsOnNavigate$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(routerNavigatedAction),
      concatLatestFrom(() => store.select(selectRouteParam('projectId'))),
      filter(([, id]) => id != null),
      map(([, id]) => ProjectsActions.fetchProjectConfigsTriggered({ projectId: Number(id) })),
    ),
  { functional: true },
);

export const fetchLogsOnNavigate$ = createEffect(
  (actions$ = inject(Actions), store = inject(Store)) =>
    actions$.pipe(
      ofType(routerNavigatedAction),
      concatLatestFrom(() => [
        store.select(selectRouteParam('projectId')),
        store.select(selectUrl),
      ]),
      filter(([, id, url]) => id != null && /\/logs$/.test(url ?? '')),
      map(([, id]) => ProjectsActions.fetchProjectLogsTriggered({ projectId: Number(id), filters: { page: 1, pageSize: 50 } })),
    ),
  { functional: true },
);
