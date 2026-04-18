import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { BrowserProfile } from '@shared/ipc';

export const AppActions = createActionGroup({
  source: 'App',
  events: {
    'Fetch Browser Profiles Triggered': emptyProps(),
    'Fetch Browser Profiles Success': props<{ browser_profiles: BrowserProfile[] }>(),
    'Fetch Browser Profiles Failure': props<{ error: string }>(),

    'Discover Browser Profiles Triggered': emptyProps(),
    'Discover Browser Profiles Success': props<{ browser_profiles: BrowserProfile[] }>(),
    'Discover Browser Profiles Failure': props<{ error: string }>(),
  },
});
