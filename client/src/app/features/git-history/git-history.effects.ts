import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { GitHistoryActions } from './git-history.actions';
import { GitHistoryService } from './git-history.service';

@Injectable()
export class GitHistoryEffects {
  private actions$ = inject(Actions);
  private service = inject(GitHistoryService);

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
