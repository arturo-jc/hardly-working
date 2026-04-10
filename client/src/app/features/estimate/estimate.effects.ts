import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, map, of, switchMap } from 'rxjs';

import { EstimateActions } from './estimate.actions';
import { EstimateService } from './estimate.service';

@Injectable()
export class EstimateEffects {
  private actions$ = inject(Actions);
  private service = inject(EstimateService);

  compute$ = createEffect(() =>
    this.actions$.pipe(
      ofType(EstimateActions.compute),
      switchMap(({ request }) =>
        this.service.estimate(request).pipe(
          map((response) => EstimateActions.computeSuccess({ response })),
          catchError((err) =>
            of(
              EstimateActions.computeFailure({
                error: err?.error?.error ?? err?.message ?? String(err),
              }),
            ),
          ),
        ),
      ),
    ),
  );
}
