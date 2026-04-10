import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { WatcherActions } from './watcher.actions';
import { WatcherService } from './watcher.service';

@Injectable()
export class WatcherEffects {
  private actions$ = inject(Actions);
  private service = inject(WatcherService);

  loadConfig$ = createEffect(() =>
    this.actions$.pipe(
      ofType(WatcherActions.loadConfig),
      switchMap(() =>
        this.service.getConfig().pipe(
          map((res) => WatcherActions.loadConfigSuccess({ directories: res.directories })),
          catchError((err) =>
            of(WatcherActions.loadConfigFailure({ error: err?.message ?? String(err) })),
          ),
        ),
      ),
    ),
  );

  updateConfig$ = createEffect(() =>
    this.actions$.pipe(
      ofType(WatcherActions.updateConfig),
      switchMap(({ directories }) =>
        this.service.updateConfig(directories).pipe(
          map((res) => WatcherActions.updateConfigSuccess({ directories: res.directories })),
          catchError((err) =>
            of(WatcherActions.updateConfigFailure({ error: err?.message ?? String(err) })),
          ),
        ),
      ),
    ),
  );

  restart$ = createEffect(() =>
    this.actions$.pipe(
      ofType(WatcherActions.restart),
      switchMap(() =>
        this.service.restart().pipe(
          map((res) => WatcherActions.restartSuccess({ directories: res.directories })),
          catchError((err) =>
            of(WatcherActions.restartFailure({ error: err?.message ?? String(err) })),
          ),
        ),
      ),
    ),
  );
}
