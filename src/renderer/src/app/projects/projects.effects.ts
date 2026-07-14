import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { Router } from '@angular/router';
import { catchError, filter, from, map, of, switchMap, tap } from 'rxjs';

import { ProjectsActions } from './projects.actions';
import { AppActions } from '../app.actions';
import { ProjectActions } from './project/project.actions';
import { errMsg } from '../shared/err-msg';
import { startOfLocalMonth, startOfLocalWeek } from '../shared/local-date';
import type { SummaryPeriod } from '../shared/activity-summary';

export const fetchProjects$ = createEffect(
  (actions$ = inject(Actions)) =>
    { return actions$.pipe(
      ofType(AppActions.initialized, ProjectsActions.fetchProjectsTriggered),
      switchMap(() =>
        from(window.api.projects.list()).pipe(
          map((r) => ProjectsActions.fetchProjectsSuccess({ projects: r.projects })),
          catchError((e) => of(ProjectsActions.fetchProjectsFailure({ error: errMsg(e) }))),
        ),
      ),
    ) },
  { functional: true },
);

export const fanOutFetchPeriodTotals$ = createEffect(
  (actions$ = inject(Actions)) =>
    { return actions$.pipe(
      ofType(ProjectsActions.fetchAllPeriodTotalsTriggered),
      switchMap(() => {
        const now = new Date();
        const end = now.toISOString();
        return of(
          ProjectsActions.fetchPeriodTotalsTriggered({
            period: 'thisWeek',
            start: startOfLocalWeek(now).toISOString(),
            end,
          }),
          ProjectsActions.fetchPeriodTotalsTriggered({
            period: 'thisMonth',
            start: startOfLocalMonth(now).toISOString(),
            end,
          }),
          ProjectsActions.fetchPeriodTotalsTriggered({ period: 'lifetime', start: null, end }),
        );
      }),
    ) },
  { functional: true },
);

function createFetchPeriodTotalsEffect(period: SummaryPeriod) {
  return createEffect(
    (actions$ = inject(Actions)) =>
      { return actions$.pipe(
        ofType(ProjectsActions.fetchPeriodTotalsTriggered),
        filter((action) => action.period === period),
        switchMap(({ start, end }) =>
          from(window.api.activityPeriods.totalsByProject(start, end)).pipe(
            map(({ totals }) =>
              ProjectsActions.fetchPeriodTotalsSuccess({ period, totals }),
            ),
            catchError((e) =>
              of(ProjectsActions.fetchPeriodTotalsFailure({ period, error: errMsg(e) })),
            ),
          ),
        ),
      ) },
    { functional: true },
  );
}

export const fetchWeekTotals$ = createFetchPeriodTotalsEffect('thisWeek');
export const fetchMonthTotals$ = createFetchPeriodTotalsEffect('thisMonth');
export const fetchLifetimeTotals$ = createFetchPeriodTotalsEffect('lifetime');

export const refreshPeriodTotalsAfterProjectUpdate$ = createEffect(
  (actions$ = inject(Actions)) => {
    return actions$.pipe(
      ofType(ProjectActions.updateProjectSuccess),
      map(() => ProjectsActions.fetchAllPeriodTotalsTriggered()),
    );
  },
  { functional: true },
);

export const create$ = createEffect(
  (actions$ = inject(Actions)) =>
    { return actions$.pipe(
      ofType(ProjectsActions.createTriggered),
      switchMap(({ name }) =>
        from(window.api.projects.create(name)).pipe(
          map((r) => ProjectsActions.createSuccess({ project: r.project })),
          catchError((e) => of(ProjectsActions.createFailure({ error: errMsg(e) }))),
        ),
      ),
    ) },
  { functional: true },
);

export const createSuccessNavigate$ = createEffect(
  (actions$ = inject(Actions), router = inject(Router)) =>
    { return actions$.pipe(
      ofType(ProjectsActions.createSuccess),
      tap(({ project }) => router.navigate(['/projects', project.id, 'config'])),
    ) },
  { functional: true, dispatch: false },
);

export const deleteProject$ = createEffect(
  (actions$ = inject(Actions)) =>
    { return actions$.pipe(
      ofType(ProjectsActions.deleteProjectTriggered),
      switchMap(({ projectId }) =>
        from(window.api.projects.delete(projectId)).pipe(
          map(() => ProjectsActions.deleteProjectSuccess({ projectId })),
          catchError((e) => of(ProjectsActions.deleteProjectFailure({ error: errMsg(e) }))),
        ),
      ),
    ) },
  { functional: true },
);
