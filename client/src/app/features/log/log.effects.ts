import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { LogActions } from './log.actions';
import { LogService } from './log.service';

@Injectable()
export class LogEffects {
  private actions$ = inject(Actions);
  private service = inject(LogService);

  load$ = createEffect(() =>
    this.actions$.pipe(
      ofType(LogActions.load),
      switchMap(({ filters }) =>
        this.service.list(filters).pipe(
          map((response) => LogActions.loadSuccess({ response })),
          catchError((err) =>
            of(LogActions.loadFailure({ error: err?.message ?? String(err) })),
          ),
        ),
      ),
    ),
  );
}
