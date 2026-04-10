import { createFeature, createReducer, on } from '@ngrx/store';

import { GitHistoryActions } from './git-history.actions';

export interface GitHistoryState {
  loading: boolean;
  error: string | null;
  lastResults: { repo: string; imported: number }[];
}

const initialState: GitHistoryState = {
  loading: false,
  error: null,
  lastResults: [],
};

export const gitHistoryFeature = createFeature({
  name: 'gitHistory',
  reducer: createReducer(
    initialState,
    on(GitHistoryActions.import, (s) => ({ ...s, loading: true, error: null })),
    on(GitHistoryActions.importSuccess, (s, { results }) => ({
      ...s,
      loading: false,
      lastResults: results,
    })),
    on(GitHistoryActions.importFailure, (s, { error }) => ({ ...s, loading: false, error })),
  ),
});
