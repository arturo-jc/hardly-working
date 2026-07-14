import { inject } from '@angular/core';
import { Action, Store } from '@ngrx/store';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { getRouterSelectors, routerNavigatedAction } from '@ngrx/router-store';
import { concatLatestFrom } from '@ngrx/operators';
import { distinctUntilChanged, map } from 'rxjs';

import { selectCurrentProjectId } from './selectors';

const { selectUrl } = getRouterSelectors();

export type OnProjectRouteEffectConfig = {
  matchUrl?: (url: string) => boolean;
  onEnter: (projectId: number) => Action;
  onLeave: () => Action;
};

export function createOnProjectRouteEffect(config: OnProjectRouteEffectConfig) {
  return createEffect(
    (actions$ = inject(Actions), store = inject(Store)) =>
      { return actions$.pipe(
        ofType(routerNavigatedAction),
        concatLatestFrom(() => [
          store.select(selectCurrentProjectId),
          store.select(selectUrl),
        ]),
        map(([, projectId, url]) => ({
          projectId,
          matches:
            projectId !== null && (config.matchUrl?.(url ?? '') ?? true),
        })),
        distinctUntilChanged(
          (a, b) => a.projectId === b.projectId && a.matches === b.matches,
        ),
        map(({ projectId, matches }) =>
          matches && projectId !== null
            ? config.onEnter(projectId)
            : config.onLeave(),
        ),
      ) },
    { functional: true },
  );
}
