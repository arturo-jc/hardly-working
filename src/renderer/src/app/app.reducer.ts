import { createFeature, createReducer, on } from '@ngrx/store';

import { AppActions } from './app.actions';
import type { BrowserProfile } from '@shared/ipc';

export type AppState = {
  browserProfiles: BrowserProfile[];
};

const initialState: AppState = {
  browserProfiles: [],
};

export const appFeature = createFeature({
  name: 'app',
  reducer: createReducer(
    initialState,
    on(AppActions.fetchBrowserProfilesSuccess, (s, { browser_profiles }) => ({
      ...s,
      browserProfiles: browser_profiles,
    })),
    on(AppActions.discoverBrowserProfilesSuccess, (s, { browser_profiles }) => ({
      ...s,
      browserProfiles: browser_profiles,
    })),
  ),
});
