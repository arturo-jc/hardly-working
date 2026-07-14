import { createFeature, createReducer, createSelector, on } from '@ngrx/store';

import { ProjectsActions } from './projects.actions';
import { ProjectActions } from './project/project.actions';
import {
  summarizeActivityTotals,
  type PeriodSlice,
  type SummaryPeriod,
} from '../shared/activity-summary';
import type { ProjectActivityTotal } from '@shared/types/activity-period';
import type { Project } from '@shared/types/project';

export type ProjectsState = {
  projects: Project[];
  createDialogOpen: boolean;
  loading: boolean;
  error: string | null;
  periodTotals: Record<SummaryPeriod, PeriodTotalsSlice>;
};

type PeriodTotalsSlice = {
  totals: ProjectActivityTotal[];
  loading: boolean;
  error: string | null;
};

const emptyPeriodTotals = (): PeriodTotalsSlice => ({
  totals: [],
  loading: false,
  error: null,
});

const initialState: ProjectsState = {
  projects: [],
  createDialogOpen: false,
  loading: false,
  error: null,
  periodTotals: {
    thisWeek: emptyPeriodTotals(),
    thisMonth: emptyPeriodTotals(),
    lifetime: emptyPeriodTotals(),
  },
};

export const projectsFeature = createFeature({
  name: 'projects',
  reducer: createReducer(
    initialState,
    on(ProjectsActions.fetchProjectsTriggered, (s): ProjectsState => ({ ...s, loading: true, error: null })),
    on(ProjectsActions.fetchProjectsSuccess, (s, { projects }): ProjectsState => ({
      ...s,
      loading: false,
      projects,
    })),
    on(ProjectsActions.fetchProjectsFailure, (s, { error }): ProjectsState => ({ ...s, loading: false, error })),

    on(ProjectsActions.fetchPeriodTotalsTriggered, (s, { period }): ProjectsState => ({
      ...s,
      periodTotals: {
        ...s.periodTotals,
        [period]: { ...s.periodTotals[period], loading: true, error: null },
      },
    })),
    on(ProjectsActions.fetchPeriodTotalsSuccess, (s, { period, totals }): ProjectsState => ({
      ...s,
      periodTotals: {
        ...s.periodTotals,
        [period]: { totals, loading: false, error: null },
      },
    })),
    on(ProjectsActions.fetchPeriodTotalsFailure, (s, { period, error }): ProjectsState => ({
      ...s,
      periodTotals: {
        ...s.periodTotals,
        [period]: { ...s.periodTotals[period], loading: false, error },
      },
    })),

    on(ProjectsActions.createDialogOpened, (s): ProjectsState => ({ ...s, createDialogOpen: true, error: null })),
    on(ProjectsActions.createDialogClosed, (s): ProjectsState => ({ ...s, createDialogOpen: false })),
    on(ProjectsActions.createTriggered, (s): ProjectsState => ({ ...s, loading: true, error: null })),
    on(ProjectsActions.createSuccess, (s, { project }): ProjectsState => ({
      ...s,
      loading: false,
      createDialogOpen: false,
      projects: [project, ...s.projects],
    })),
    on(ProjectsActions.createFailure, (s, { error }): ProjectsState => ({ ...s, loading: false, error })),

    on(ProjectsActions.deleteProjectTriggered, (s): ProjectsState => ({ ...s, loading: true, error: null })),
    on(ProjectsActions.deleteProjectSuccess, (s, { projectId }): ProjectsState => ({
      ...s,
      loading: false,
      projects: s.projects.filter((p) => p.id !== projectId),
      periodTotals: mapPeriodTotals(s.periodTotals, (slice) => ({
        ...slice,
        totals: slice.totals.filter((t) => t.projectId !== projectId),
      })),
    })),
    on(ProjectsActions.deleteProjectFailure, (s, { error }): ProjectsState => ({ ...s, loading: false, error })),

    on(ProjectActions.updateProjectSuccess, (s, { project }): ProjectsState => ({
      ...s,
      projects: s.projects.map((p) =>
        p.id === project.id
          ? {
              id: project.id,
              name: project.name,
              lastUpdatedAt: project.lastUpdatedAt,
            }
          : p,
      ),
    })),
  ),
});

export type PeriodSummary = {
  slice: PeriodSlice;
  revenue: number | null;
  currencyCode: string;
};

function summarizeTotals(
  totals: ProjectActivityTotal[],
  loading: boolean,
  error: string | null,
): PeriodSummary {
  // First-ever load: nothing to show yet, so the card renders '…'. On
  // refetch the previous totals are preserved and keep displaying.
  const pending = loading && totals.length === 0;
  const summary = summarizeActivityTotals(totals);
  return {
    slice: {
      totalSeconds: pending ? null : summary.totalSeconds,
      loading,
      error,
    },
    revenue: pending ? null : summary.revenue,
    currencyCode: summary.currencyCode,
  };
}

export const selectWeekSummary = createSelector(
  projectsFeature.selectPeriodTotals,
  ({ thisWeek }) => summarizeTotals(thisWeek.totals, thisWeek.loading, thisWeek.error),
);

export const selectMonthSummary = createSelector(
  projectsFeature.selectPeriodTotals,
  ({ thisMonth }) => summarizeTotals(thisMonth.totals, thisMonth.loading, thisMonth.error),
);

export const selectLifetimeSummary = createSelector(
  projectsFeature.selectPeriodTotals,
  ({ lifetime }) => summarizeTotals(lifetime.totals, lifetime.loading, lifetime.error),
);

export const selectMonthTotalsSlice = createSelector(
  projectsFeature.selectPeriodTotals,
  ({ thisMonth }) => thisMonth,
);

function mapPeriodTotals(
  totals: ProjectsState['periodTotals'],
  mapSlice: (slice: PeriodTotalsSlice) => PeriodTotalsSlice,
): ProjectsState['periodTotals'] {
  return {
    thisWeek: mapSlice(totals.thisWeek),
    thisMonth: mapSlice(totals.thisMonth),
    lifetime: mapSlice(totals.lifetime),
  };
}
