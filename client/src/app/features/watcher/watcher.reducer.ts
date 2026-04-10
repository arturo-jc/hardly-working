import { createFeature, createReducer, on } from '@ngrx/store';

import { WatcherActions } from './watcher.actions';

export interface WatcherState {
  directories: string[];
  loading: boolean;
  error: string | null;
}

const initialState: WatcherState = {
  directories: [],
  loading: false,
  error: null,
};

export const watcherFeature = createFeature({
  name: 'watcher',
  reducer: createReducer(
    initialState,
    on(WatcherActions.loadConfig, (s) => ({ ...s, loading: true, error: null })),
    on(WatcherActions.loadConfigSuccess, (s, { directories }) => ({
      ...s,
      directories,
      loading: false,
    })),
    on(WatcherActions.loadConfigFailure, (s, { error }) => ({ ...s, loading: false, error })),
    on(WatcherActions.updateConfig, (s) => ({ ...s, loading: true, error: null })),
    on(WatcherActions.updateConfigSuccess, (s, { directories }) => ({
      ...s,
      directories,
      loading: false,
    })),
    on(WatcherActions.updateConfigFailure, (s, { error }) => ({ ...s, loading: false, error })),
    on(WatcherActions.restart, (s) => ({ ...s, loading: true, error: null })),
    on(WatcherActions.restartSuccess, (s, { directories }) => ({
      ...s,
      directories,
      loading: false,
    })),
    on(WatcherActions.restartFailure, (s, { error }) => ({ ...s, loading: false, error })),
  ),
});
