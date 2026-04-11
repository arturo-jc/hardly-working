import { createFeature, createReducer, on } from '@ngrx/store';

import { GitHistoryActions } from './git-history.actions';

export interface GitHistoryState {
  repos: string[];
  loading: boolean;
  error: string | null;
  lastResults: { repo: string; imported: number }[];
}

const initialState: GitHistoryState = {
  repos: [],
  loading: false,
  error: null,
  lastResults: [],
};

export const gitHistoryFeature = createFeature({
  name: 'gitHistory',
  reducer: createReducer(
    initialState,
    on(GitHistoryActions.loadConfig, (s) => ({ ...s, loading: true, error: null })),
    on(GitHistoryActions.loadConfigSuccess, (s, { repos }) => ({ ...s, repos, loading: false })),
    on(GitHistoryActions.loadConfigFailure, (s, { error }) => ({ ...s, loading: false, error })),
    on(GitHistoryActions.updateConfig, (s) => ({ ...s, loading: true, error: null })),
    on(GitHistoryActions.updateConfigSuccess, (s, { repos }) => ({ ...s, repos, loading: false })),
    on(GitHistoryActions.updateConfigFailure, (s, { error }) => ({ ...s, loading: false, error })),
    on(GitHistoryActions.import, (s) => ({ ...s, loading: true, error: null })),
    on(GitHistoryActions.importSuccess, (s, { results }) => ({
      ...s,
      loading: false,
      lastResults: results,
    })),
    on(GitHistoryActions.importFailure, (s, { error }) => ({ ...s, loading: false, error })),
  ),
});
