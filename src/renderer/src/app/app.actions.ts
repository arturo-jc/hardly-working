import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { BrowserProfile } from '@shared/types/project';

export const AppActions = createActionGroup({
  source: 'App',
  events: {
    'Initialized': emptyProps(),

    'Fetch Browser Profiles Triggered': emptyProps(),
    'Fetch Browser Profiles Success': props<{ browserProfiles: BrowserProfile[] }>(),
    'Fetch Browser Profiles Failure': props<{ error: string }>(),

    'Discover Browser Profiles Triggered': emptyProps(),
    'Discover Browser Profiles Success': props<{ browserProfiles: BrowserProfile[] }>(),
    'Discover Browser Profiles Failure': props<{ error: string }>(),
  },
});
