import { createFeature, createReducer, on } from '@ngrx/store';

import { ProjectsActions } from './projects.actions';
import type { BrowserProfile, LogFilters, LogsResponse, ProjectDetails, Project } from '@shared/ipc';

export type ProjectsState = {
  list: Project[];
  details: Record<number, ProjectDetails>;
  browserProfiles: BrowserProfile[];
  logs: LogsResponse | null;
  logFilters: LogFilters;
  createDialogOpen: boolean;
  loading: boolean;
  loadingMap: Record<number, boolean>;
  error: string | null;
  errorMap: Record<number, string | null>;
};

const initialState: ProjectsState = {
  list: [],
  details: {},
  browserProfiles: [],
  logs: null,
  logFilters: { page: 1, pageSize: 50 },
  createDialogOpen: false,
  loading: false,
  loadingMap: {},
  error: null,
  errorMap: {},
};

export const projectsFeature = createFeature({
  name: 'projects',
  reducer: createReducer(
    initialState,
    // ── List ──
    on(ProjectsActions.fetchProjectsTriggered, (s) => ({ ...s, loading: true, error: null })),
    on(ProjectsActions.fetchProjectsSuccess, (s, { projects }) => ({
      ...s,
      loading: false,
      list: projects,
    })),
    on(ProjectsActions.fetchProjectsFailure, (s, { error }) => ({ ...s, loading: false, error })),

    // ── Create ──
    on(ProjectsActions.createDialogOpened, (s) => ({ ...s, createDialogOpen: true, error: null })),
    on(ProjectsActions.createDialogClosed, (s) => ({ ...s, createDialogOpen: false })),
    on(ProjectsActions.createTriggered, (s) => ({ ...s, loading: true, error: null })),
    on(ProjectsActions.createSuccess, (s, { project }) => ({
      ...s,
      loading: false,
      createDialogOpen: false,
      list: [project, ...s.list],
    })),
    on(ProjectsActions.createFailure, (s, { error }) => ({ ...s, loading: false, error })),

    // ── Details ──
    on(ProjectsActions.fetchProjectConfigsTriggered, (s, { projectId }) => ({
      ...s,
      loadingMap: { ...s.loadingMap, [projectId]: true },
      errorMap: { ...s.errorMap, [projectId]: null },
    })),
    on(ProjectsActions.fetchProjectConfigsSuccess, (s, { details }) => ({
      ...s,
      loadingMap: { ...s.loadingMap, [details.project.id]: false },
      details: { ...s.details, [details.project.id]: details },
    })),
    on(ProjectsActions.fetchProjectConfigsFailure, (s, { projectId, error }) => ({
      ...s,
      loadingMap: { ...s.loadingMap, [projectId]: false },
      errorMap: { ...s.errorMap, [projectId]: error },
    })),

    // ── Update project ──
    on(ProjectsActions.updateProjectTriggered, (s, { projectId }) => ({
      ...s,
      loadingMap: { ...s.loadingMap, [projectId]: true },
      errorMap: { ...s.errorMap, [projectId]: null },
    })),
    on(ProjectsActions.updateProjectSuccess, (s, { details }) => ({
      ...s,
      loadingMap: { ...s.loadingMap, [details.project.id]: false },
      details: { ...s.details, [details.project.id]: details },
    })),
    on(ProjectsActions.updateProjectFailure, (s, { projectId, error }) => ({
      ...s,
      loadingMap: { ...s.loadingMap, [projectId]: false },
      errorMap: { ...s.errorMap, [projectId]: error },
    })),

    // ── Delete project ──
    on(ProjectsActions.deleteProjectTriggered, (s) => ({ ...s, loading: true, error: null })),
    on(ProjectsActions.deleteProjectSuccess, (s, { projectId }) => {
      const { [projectId]: _, ...details } = s.details;
      return {
        ...s,
        loading: false,
        list: s.list.filter((p) => p.id !== projectId),
        details,
      };
    }),
    on(ProjectsActions.deleteProjectFailure, (s, { error }) => ({ ...s, loading: false, error })),

    // ── Browser profiles (discovered) ──
    on(ProjectsActions.fetchBrowserProfilesSuccess, (s, { browser_profiles }) => ({
      ...s,
      browserProfiles: browser_profiles,
    })),
    on(ProjectsActions.fetchBrowserProfilesFailure, (s, { error }) => ({ ...s, error })),
    on(ProjectsActions.discoverBrowserProfilesSuccess, (s, { browser_profiles }) => ({
      ...s,
      browserProfiles: browser_profiles,
    })),
    on(ProjectsActions.discoverBrowserProfilesFailure, (s, { error }) => ({ ...s, error })),

    // ── Logs ──
    on(ProjectsActions.fetchProjectLogsTriggered, (s, { filters }) => ({
      ...s,
      loading: true,
      error: null,
      logFilters: filters,
    })),
    on(ProjectsActions.fetchProjectLogsSuccess, (s, { response }) => ({
      ...s,
      loading: false,
      logs: response,
    })),
    on(ProjectsActions.fetchProjectLogsFailure, (s, { error }) => ({ ...s, loading: false, error })),

    on(ProjectsActions.deleteLogAttributionsSuccess, (s, { items }) => {
      if (!s.logs) return s;
      const keys = new Set(items.map((i) => `${i.kind}:${i.id}`));
      return {
        ...s,
        logs: {
          ...s.logs,
          rows: s.logs.rows.filter((r) => !keys.has(`${r.kind}:${r.id}`)),
          total: Math.max(0, s.logs.total - items.length),
        },
      };
    }),
    on(ProjectsActions.deleteLogAttributionsFailure, (s, { error }) => ({ ...s, error })),
  ),
});
