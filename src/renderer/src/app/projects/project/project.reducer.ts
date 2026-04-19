import { createFeature, createReducer, on } from '@ngrx/store';

import { ProjectActions } from './project.actions';
import { ProjectsActions } from '../projects.actions';
import type { Directory, ProjectBrowserProfile, Repo } from '@shared/ipc';

export type ProjectState = {
  id: number | null;
  name: string;
  created_at: string;
  last_updated_at: string;
  idle_timeout_seconds: number;
  trailing_duration_seconds: number;
  directories: Directory[];
  repos: Repo[];
  browser_profiles: ProjectBrowserProfile[];
  loading: boolean;
  error: string | null;
};

const initialState: ProjectState = {
  id: null,
  name: '',
  created_at: '',
  last_updated_at: '',
  idle_timeout_seconds: 0,
  trailing_duration_seconds: 0,
  directories: [],
  repos: [],
  browser_profiles: [],
  loading: false,
  error: null,
};

export const projectFeature = createFeature({
  name: 'project',
  reducer: createReducer(
    initialState,

    on(ProjectActions.fetchProjectTriggered, (_s, { projectId }) => ({
      ...initialState,
      id: projectId,
      loading: true,
    })),
    on(ProjectActions.fetchProjectSuccess, (s, { project }) => ({
      ...s,
      ...project,
      loading: false,
      error: null,
    })),
    on(ProjectActions.fetchProjectFailure, (s, { error }) => ({
      ...s,
      loading: false,
      error,
    })),

    on(ProjectActions.updateProjectTriggered, (s) => ({ ...s, loading: true, error: null })),
    on(ProjectActions.updateProjectSuccess, (s, { project }) => ({
      ...s,
      ...project,
      loading: false,
      error: null,
    })),
    on(ProjectActions.updateProjectFailure, (s, { error }) => ({
      ...s,
      loading: false,
      error,
    })),

    on(ProjectActions.projectCleared, () => initialState),

    on(ProjectsActions.deleteProjectSuccess, (s, { projectId }) => {
      if (s.id !== projectId) return s;
      return initialState;
    }),
  ),
});
