import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { BrowserHistoryActions } from './browser-history.actions';
import { BrowserHistoryService } from './browser-history.service';

@Injectable()
export class BrowserHistoryEffects {
  private actions$ = inject(Actions);
  private service = inject(BrowserHistoryService);

  loadConfig$ = createEffect(() =>
    this.actions$.pipe(
      ofType(BrowserHistoryActions.loadConfig),
      switchMap(() =>
        this.service.getConfig().pipe(
          map((res) =>
            BrowserHistoryActions.loadConfigSuccess({
              profiles: res.profiles,
              urls: res.urls,
            }),
          ),
          catchError((err) =>
            of(
              BrowserHistoryActions.loadConfigFailure({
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
      ofType(BrowserHistoryActions.updateConfig),
      switchMap(({ profiles, urls }) =>
        this.service.updateConfig(profiles, urls).pipe(
          map((res) =>
            BrowserHistoryActions.updateConfigSuccess({
              profiles: res.profiles,
              urls: res.urls,
            }),
          ),
          catchError((err) =>
            of(
              BrowserHistoryActions.updateConfigFailure({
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
