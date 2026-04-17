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

export const updateProject$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.updateProjectTriggered),
      switchMap(({ projectId, patch }) =>
        from(window.api.projects.update(projectId, patch)).pipe(
          map((details) => ProjectsActions.updateProjectSuccess({ details })),
          catchError((e) =>
            of(ProjectsActions.updateProjectFailure({ projectId, error: errMsg(e) })),
          ),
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

export const fetchProjectLogs$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.fetchProjectLogsTriggered),
      switchMap(({ projectId, filters }) =>
        from(window.api.events.query(projectId, filters)).pipe(
          map((response) => ProjectsActions.fetchProjectLogsSuccess({ response })),
          catchError((e) => of(ProjectsActions.fetchProjectLogsFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const deleteLogAttributions$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.deleteLogAttributionsTriggered),
      switchMap(({ projectId, items }) =>
        from(window.api.events.deleteAttributions(projectId, items)).pipe(
          map(() => ProjectsActions.deleteLogAttributionsSuccess({ items })),
          catchError((e) =>
            of(ProjectsActions.deleteLogAttributionsFailure({ error: errMsg(e) })),
          ),
        ),
      ),
    ),
  { functional: true },
);

export const fetchActivityPeriods$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(ProjectsActions.fetchActivityPeriodsTriggered),
      switchMap(({ projectId, start, end }) =>
        from(window.api.activityPeriods.resolve(projectId, start, end)).pipe(
          map((r) =>
            ProjectsActions.fetchActivityPeriodsSuccess({
              projectId,
              periods: r.periods,
            }),
          ),
          catchError((e) =>
            of(
              ProjectsActions.fetchActivityPeriodsFailure({
                projectId,
                error: errMsg(e),
              }),
            ),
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
