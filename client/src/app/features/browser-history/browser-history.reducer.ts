import { createFeature, createReducer, on } from '@ngrx/store';

import { BrowserHistoryActions } from './browser-history.actions';

export interface BrowserHistoryState {
  profiles: string[];
  urls: string[];
  loading: boolean;
  error: string | null;
  lastResults: { profile: string; imported: number }[];
}

const initialState: BrowserHistoryState = {
  profiles: [],
  urls: [],
  loading: false,
  error: null,
  lastResults: [],
};

export const browserHistoryFeature = createFeature({
  name: 'browserHistory',
  reducer: createReducer(
    initialState,
    on(BrowserHistoryActions.loadConfig, (s) => ({ ...s, loading: true, error: null })),
    on(BrowserHistoryActions.loadConfigSuccess, (s, { profiles, urls }) => ({
      ...s,
      profiles,
      urls,
      loading: false,
    })),
    on(BrowserHistoryActions.loadConfigFailure, (s, { error }) => ({
      ...s,
      loading: false,
      error,
    })),
    on(BrowserHistoryActions.updateConfig, (s) => ({ ...s, loading: true, error: null })),
    on(BrowserHistoryActions.updateConfigSuccess, (s, { profiles, urls }) => ({
      ...s,
      profiles,
      urls,
      loading: false,
    })),
    on(BrowserHistoryActions.updateConfigFailure, (s, { error }) => ({
      ...s,
      loading: false,
      error,
    })),
    on(BrowserHistoryActions.import, (s) => ({ ...s, loading: true, error: null })),
    on(BrowserHistoryActions.importSuccess, (s, { results }) => ({
      ...s,
      loading: false,
      lastResults: results,
    })),
    on(BrowserHistoryActions.importFailure, (s, { error }) => ({ ...s, loading: false, error })),
  ),
});
