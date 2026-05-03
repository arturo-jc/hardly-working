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
  hourly_rate_cents: number | null;
  currency_code: string;
  directories: Directory[];
  repos: Repo[];
  browser_profiles: ProjectBrowserProfile[];
  fetchLoading: boolean;
  fetchError: string | null;
  updateLoading: boolean;
  updateError: string | null;
};

const initialState: ProjectState = {
  id: null,
  name: '',
  created_at: '',
  last_updated_at: '',
  idle_timeout_seconds: 0,
  trailing_duration_seconds: 0,
  hourly_rate_cents: null,
  currency_code: 'USD',
  directories: [],
  repos: [],
  browser_profiles: [],
  fetchLoading: false,
  fetchError: null,
  updateLoading: false,
  updateError: null,
};

export const projectFeature = createFeature({
  name: 'project',
  reducer: createReducer(
    initialState,

    on(ProjectActions.fetchProjectTriggered, () => ({
      ...initialState,
      fetchLoading: true,
    })),
    on(ProjectActions.fetchProjectSuccess, (s, { project }) => ({
      ...s,
      ...project,
      fetchLoading: false,
      fetchError: null,
    })),
    on(ProjectActions.fetchProjectFailure, (s, { error }) => ({
      ...s,
      fetchLoading: false,
      fetchError: error,
    })),

    on(ProjectActions.updateProjectTriggered, (s) => ({
      ...s,
      updateLoading: true,
      updateError: null,
    })),
    on(ProjectActions.updateProjectSuccess, (s, { project }) => ({
      ...s,
      ...project,
      updateLoading: false,
      updateError: null,
    })),
    on(ProjectActions.updateProjectFailure, (s, { error }) => ({
      ...s,
      updateLoading: false,
      updateError: error,
    })),

    on(ProjectActions.projectCleared, () => initialState),

    on(ProjectsActions.deleteProjectSuccess, (s, { projectId }) => {
      if (s.id !== projectId) return s;
      return initialState;
    }),
  ),
});
