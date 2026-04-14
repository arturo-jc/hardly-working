import { createFeature, createReducer, on } from '@ngrx/store';

import { ProjectsActions } from './projects.actions';
import type { LogFilters, LogsResponse, ProjectDetails, Project } from '@shared/ipc';

export type ProjectsState = {
  list: Project[];
  details: Record<number, ProjectDetails>;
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

    // ── Directories ──
    on(ProjectsActions.addDirectorySuccess, (s, { projectId, directory }) => {
      const current = s.details[projectId];
      if (!current) return s;
      if (current.directories.some((d) => d.id === directory.id)) return s;
      return {
        ...s,
        details: { ...s.details, [projectId]: { ...current, directories: [...current.directories, directory] } },
      };
    }),
    on(ProjectsActions.addDirectoryFailure, (s, { error }) => ({ ...s, error })),
    on(ProjectsActions.removeDirectorySuccess, (s, { projectId, directoryId }) => {
      const current = s.details[projectId];
      if (!current) return s;
      return {
        ...s,
        details: {
          ...s.details,
          [projectId]: {
            ...current,
            directories: current.directories.filter((d) => d.id !== directoryId),
          },
        },
      };
    }),
    on(ProjectsActions.removeDirectoryFailure, (s, { error }) => ({ ...s, error })),

    // ── Repos ──
    on(ProjectsActions.addRepoSuccess, (s, { projectId, repo }) => {
      const current = s.details[projectId];
      if (!current) return s;
      if (current.repos.some((r) => r.id === repo.id)) return s;
      return { ...s, details: { ...s.details, [projectId]: { ...current, repos: [...current.repos, repo] } } };
    }),
    on(ProjectsActions.addRepoFailure, (s, { error }) => ({ ...s, error })),
    on(ProjectsActions.removeRepoSuccess, (s, { projectId, repoId }) => {
      const current = s.details[projectId];
      if (!current) return s;
      return {
        ...s,
        details: {
          ...s.details,
          [projectId]: { ...current, repos: current.repos.filter((r) => r.id !== repoId) },
        },
      };
    }),
    on(ProjectsActions.removeRepoFailure, (s, { error }) => ({ ...s, error })),

    // ── Browser profiles ──
    on(ProjectsActions.addBrowserProfileSuccess, (s, { projectId, profile }) => {
      const current = s.details[projectId];
      if (!current) return s;
      if (current.browser_profiles.some((p) => p.id === profile.id)) return s;
      return {
        ...s,
        details: {
          ...s.details,
          [projectId]: {
            ...current,
            browser_profiles: [...current.browser_profiles, profile],
          },
        },
      };
    }),
    on(ProjectsActions.addBrowserProfileFailure, (s, { error }) => ({ ...s, error })),
    on(ProjectsActions.removeBrowserProfileSuccess, (s, { projectId, projectBrowserProfileId }) => {
      const current = s.details[projectId];
      if (!current) return s;
      return {
        ...s,
        details: {
          ...s.details,
          [projectId]: {
            ...current,
            browser_profiles: current.browser_profiles.filter(
              (p) => p.id !== projectBrowserProfileId,
            ),
          },
        },
      };
    }),
    on(ProjectsActions.removeBrowserProfileFailure, (s, { error }) => ({ ...s, error })),

    // ── URL rules ──
    on(
      ProjectsActions.addUrlRuleSuccess,
      (s, { projectId, projectBrowserProfileId, url_rule }) => {
        const current = s.details[projectId];
        if (!current) return s;
        return {
          ...s,
          details: {
            ...s.details,
            [projectId]: {
              ...current,
              browser_profiles: current.browser_profiles.map((p) =>
                p.id === projectBrowserProfileId
                  ? { ...p, url_rules: [...p.url_rules, url_rule] }
                  : p,
              ),
            },
          },
        };
      },
    ),
    on(ProjectsActions.addUrlRuleFailure, (s, { error }) => ({ ...s, error })),
    on(
      ProjectsActions.removeUrlRuleSuccess,
      (s, { projectId, projectBrowserProfileId, urlRuleId }) => {
        const current = s.details[projectId];
        if (!current) return s;
        return {
          ...s,
          details: {
            ...s.details,
            [projectId]: {
              ...current,
              browser_profiles: current.browser_profiles.map((p) =>
                p.id === projectBrowserProfileId
                  ? { ...p, url_rules: p.url_rules.filter((r) => r.id !== urlRuleId) }
                  : p,
              ),
            },
          },
        };
      },
    ),
    on(ProjectsActions.removeUrlRuleFailure, (s, { error }) => ({ ...s, error })),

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

    on(ProjectsActions.deleteLogAttributionSuccess, (s, { id, kind }) => {
      if (!s.logs) return s;
      return {
        ...s,
        logs: {
          ...s.logs,
          rows: s.logs.rows.filter((r) => !(r.id === id && r.kind === kind)),
          total: Math.max(0, s.logs.total - 1),
        },
      };
    }),
    on(ProjectsActions.deleteLogAttributionFailure, (s, { error }) => ({ ...s, error })),
  ),
});
