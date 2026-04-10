import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { BrowserHistoryActions } from './browser-history.actions';
import { BrowserHistoryService } from './browser-history.service';

@Injectable()
export class BrowserHistoryEffects {
  private actions$ = inject(Actions);
  private service = inject(BrowserHistoryService);

  import$ = createEffect(() =>
    this.actions$.pipe(
      ofType(BrowserHistoryActions.import),
      switchMap(({ profiles, urls, start, end }) =>
        this.service.importHistory({ profiles, urls, start, end }).pipe(
          map((res) => BrowserHistoryActions.importSuccess({ results: res.results })),
          catchError((err) =>
            of(
              BrowserHistoryActions.importFailure({
                error: err?.error?.error ?? err?.message ?? String(err),
              }),
            ),
          ),
        ),
      ),
    ),
  );
}
