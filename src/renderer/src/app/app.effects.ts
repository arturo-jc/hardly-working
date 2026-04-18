import { inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { catchError, from, map, of, switchMap } from 'rxjs';

import { AppActions } from './app.actions';
import { errMsg } from './shared/err-msg';

export const fetchBrowserProfiles$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(AppActions.fetchBrowserProfilesTriggered),
      switchMap(() =>
        from(window.api.browserProfiles.list()).pipe(
          map((r) =>
            AppActions.fetchBrowserProfilesSuccess({ browser_profiles: r.browser_profiles }),
          ),
          catchError((e) => of(AppActions.fetchBrowserProfilesFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);

export const discoverBrowserProfiles$ = createEffect(
  (actions$ = inject(Actions)) =>
    actions$.pipe(
      ofType(AppActions.discoverBrowserProfilesTriggered),
      switchMap(() =>
        from(window.api.browserProfiles.discover()).pipe(
          map((r) =>
            AppActions.discoverBrowserProfilesSuccess({ browser_profiles: r.browser_profiles }),
          ),
          catchError((e) => of(AppActions.discoverBrowserProfilesFailure({ error: errMsg(e) }))),
        ),
      ),
    ),
  { functional: true },
);
