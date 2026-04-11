import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { GitHistoryActions } from './git-history.actions';
import { GitHistoryService } from './git-history.service';

@Injectable()
export class GitHistoryEffects {
  private actions$ = inject(Actions);
  private service = inject(GitHistoryService);

  loadConfig$ = createEffect(() =>
    this.actions$.pipe(
      ofType(GitHistoryActions.loadConfig),
      switchMap(() =>
        this.service.getConfig().pipe(
          map((res) => GitHistoryActions.loadConfigSuccess({ repos: res.repos })),
          catchError((err) =>
            of(
              GitHistoryActions.loadConfigFailure({
                error: err?.error?.error ?? err?.message ?? String(err),
              }),
            ),
          ),
        ),
      ),
    ),
  );

  updateConfig$ = createEffect(() =>
    this.actions$.pipe(
      ofType(GitHistoryActions.updateConfig),
      switchMap(({ repos }) =>
        this.service.updateConfig(repos).pipe(
          map((res) => GitHistoryActions.updateConfigSuccess({ repos: res.repos })),
          catchError((err) =>
            of(
              GitHistoryActions.updateConfigFailure({
                error: err?.error?.error ?? err?.message ?? String(err),
              }),
            ),
          ),
        ),
      ),
    ),
  );

  import$ = createEffect(() =>
    this.actions$.pipe(
      ofType(GitHistoryActions.import),
      switchMap(({ repos, start, end }) =>
        this.service.importCommits({ repos, start, end }).pipe(
          map((res) => GitHistoryActions.importSuccess({ results: res.results })),
          catchError((err) =>
            of(
              GitHistoryActions.importFailure({
                error: err?.error?.error ?? err?.message ?? String(err),
              }),
            ),
          ),
        ),
      ),
    ),
  );
}
