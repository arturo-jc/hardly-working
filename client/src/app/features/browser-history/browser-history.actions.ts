import { createActionGroup, emptyProps, props } from '@ngrx/store';

export const BrowserHistoryActions = createActionGroup({
  source: 'BrowserHistory',
  events: {
    'Load Config': emptyProps(),
    'Load Config Success': props<{ profiles: string[]; urls: string[] }>(),
    'Load Config Failure': props<{ error: string }>(),
    'Update Config': props<{ profiles: string[]; urls: string[] }>(),
    'Update Config Success': props<{ profiles: string[]; urls: string[] }>(),
    'Update Config Failure': props<{ error: string }>(),
    Import: props<{ profiles: string[]; urls: string[]; start?: string; end?: string }>(),
    'Import Success': props<{ results: { profile: string; imported: number }[] }>(),
    'Import Failure': props<{ error: string }>(),
  },
});
