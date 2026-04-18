import { createFeature, createReducer, on } from '@ngrx/store';

import { ProjectsActions } from './projects.actions';
import { ProjectActions } from './project/project.actions';
import type { Project } from '@shared/ipc';

export type ProjectsState = {
  projects: Project[];
  createDialogOpen: boolean;
  loading: boolean;
  error: string | null;
};

const initialState: ProjectsState = {
  projects: [],
  createDialogOpen: false,
  loading: false,
  error: null,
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
    })),
    on(ProjectsActions.deleteProjectFailure, (s, { error }) => ({ ...s, loading: false, error })),

    on(ProjectActions.updateProjectSuccess, (s, { projectId, project }) => ({
      ...s,
      projects: s.projects.map((p) =>
        p.id === projectId
          ? {
              id: project.id,
              name: project.name,
              created_at: project.created_at,
              last_updated_at: project.last_updated_at,
              idle_timeout_seconds: project.idle_timeout_seconds,
              trailing_duration_seconds: project.trailing_duration_seconds,
            }
          : p,
      ),
    })),
  ),
});
