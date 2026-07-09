import { createFeature, createReducer, on } from '@ngrx/store';

import { ProjectsActions } from './projects.actions';
import { ProjectActions } from './project/project.actions';
import type { ProjectActivityTotal } from '@shared/types/activity-period';
import type { Project } from '@shared/types/project';

export type ProjectsState = {
  projects: Project[];
  createDialogOpen: boolean;
  loading: boolean;
  error: string | null;
  monthTotals: ProjectActivityTotal[];
  monthTotalsLoading: boolean;
  monthTotalsError: string | null;
};

const initialState: ProjectsState = {
  projects: [],
  createDialogOpen: false,
  loading: false,
  error: null,
  monthTotals: [],
  monthTotalsLoading: false,
  monthTotalsError: null,
};

export const projectsFeature = createFeature({
  name: 'projects',
  reducer: createReducer(
    initialState,
    on(ProjectsActions.fetchProjectsTriggered, (s) => ({ ...s, loading: true, error: null })),
    on(ProjectsActions.fetchProjectsSuccess, (s, { projects }) => ({
      ...s,
      loading: false,
      projects,
    })),
    on(ProjectsActions.fetchProjectsFailure, (s, { error }) => ({ ...s, loading: false, error })),

    on(ProjectsActions.fetchMonthTotalsTriggered, (s) => ({
      ...s,
      monthTotalsLoading: true,
      monthTotalsError: null,
    })),
    on(ProjectsActions.fetchMonthTotalsSuccess, (s, { totals }) => ({
      ...s,
      monthTotalsLoading: false,
      monthTotals: totals,
    })),
    on(ProjectsActions.fetchMonthTotalsFailure, (s, { error }) => ({
      ...s,
      monthTotalsLoading: false,
      monthTotalsError: error,
    })),

    on(ProjectsActions.createDialogOpened, (s) => ({ ...s, createDialogOpen: true, error: null })),
    on(ProjectsActions.createDialogClosed, (s) => ({ ...s, createDialogOpen: false })),
    on(ProjectsActions.createTriggered, (s) => ({ ...s, loading: true, error: null })),
    on(ProjectsActions.createSuccess, (s, { project }) => ({
      ...s,
      loading: false,
      createDialogOpen: false,
      projects: [project, ...s.projects],
    })),
    on(ProjectsActions.createFailure, (s, { error }) => ({ ...s, loading: false, error })),

    on(ProjectsActions.deleteProjectTriggered, (s) => ({ ...s, loading: true, error: null })),
    on(ProjectsActions.deleteProjectSuccess, (s, { projectId }) => ({
      ...s,
      loading: false,
      projects: s.projects.filter((p) => p.id !== projectId),
      monthTotals: s.monthTotals.filter((t) => t.projectId !== projectId),
    })),
    on(ProjectsActions.deleteProjectFailure, (s, { error }) => ({ ...s, loading: false, error })),

    on(ProjectActions.updateProjectSuccess, (s, { project }) => ({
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
