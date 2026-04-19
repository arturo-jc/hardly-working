import { getRouterSelectors } from '@ngrx/router-store';
import { createSelector } from '@ngrx/store';

const { selectRouteParam } = getRouterSelectors();

export const selectCurrentProjectId = createSelector(
  selectRouteParam('projectId'),
  (id): number | null => (id != null ? Number(id) : null),
);
