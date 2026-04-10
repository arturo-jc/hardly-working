import { createActionGroup, props } from '@ngrx/store';

export const BrowserHistoryActions = createActionGroup({
  source: 'BrowserHistory',
  events: {
    Import: props<{ profiles: string[]; urls: string[]; start?: string; end?: string }>(),
    'Import Success': props<{ results: { profile: string; imported: number }[] }>(),
    'Import Failure': props<{ error: string }>(),
  },
});
