import { createFeature, createReducer, on } from '@ngrx/store';

import { AppActions } from './app.actions';
import type { BrowserProfile } from '@shared/types/project';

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
    on(AppActions.fetchBrowserProfilesSuccess, (s, { browserProfiles }) => ({
      ...s,
      browserProfiles,
    })),
    on(AppActions.discoverBrowserProfilesSuccess, (s, { browserProfiles }) => ({
      ...s,
      browserProfiles,
    })),
  ),
});
