import { createFeature, createReducer, on } from '@ngrx/store';

import { ProjectActions } from './project.actions';
import { ProjectsActions } from '../projects.actions';
import type { Directory, ProjectBrowserProfile, Repo } from '@shared/types/project';

export type ProjectState = {
  id: number | null;
  name: string;
  createdAt: string;
  lastUpdatedAt: string;
  idleTimeoutSeconds: number;
  trailingDurationSeconds: number;
  hourlyRateCents: number | null;
  currencyCode: string;
  directories: Directory[];
  repos: Repo[];
  browserProfiles: ProjectBrowserProfile[];
  fetchLoading: boolean;
  fetchError: string | null;
  updateLoading: boolean;
  updateError: string | null;
};

const initialState: ProjectState = {
  id: null,
  name: '',
  createdAt: '',
  lastUpdatedAt: '',
  idleTimeoutSeconds: 0,
  trailingDurationSeconds: 0,
  hourlyRateCents: null,
  currencyCode: 'USD',
  directories: [],
  repos: [],
  browserProfiles: [],
  fetchLoading: false,
  fetchError: null,
  updateLoading: false,
  updateError: null,
};

export const projectFeature = createFeature({
  name: 'project',
  reducer: createReducer(
    initialState,

    on(ProjectActions.fetchProjectTriggered, (): ProjectState => ({
      ...initialState,
      fetchLoading: true,
    })),
    on(ProjectActions.fetchProjectSuccess, (s, { project }): ProjectState => ({
      ...s,
      ...project,
      fetchLoading: false,
      fetchError: null,
    })),
    on(ProjectActions.fetchProjectFailure, (s, { error }): ProjectState => ({
      ...s,
      fetchLoading: false,
      fetchError: error,
    })),

    on(ProjectActions.updateProjectTriggered, (s): ProjectState => ({
      ...s,
      updateLoading: true,
      updateError: null,
    })),
    on(ProjectActions.updateProjectSuccess, (s, { project }): ProjectState => ({
      ...s,
      ...project,
      updateLoading: false,
      updateError: null,
    })),
    on(ProjectActions.updateProjectFailure, (s, { error }): ProjectState => ({
      ...s,
      updateLoading: false,
      updateError: error,
    })),

    on(ProjectActions.projectCleared, (): ProjectState => initialState),

    on(ProjectsActions.deleteProjectSuccess, (s, { projectId }): ProjectState => {
      if (s.id !== projectId) return s;
      return initialState;
    }),
  ),
});
