import { createActionGroup, emptyProps, props } from '@ngrx/store';

export const WatcherActions = createActionGroup({
  source: 'Watcher',
  events: {
    'Load Config': emptyProps(),
    'Load Config Success': props<{ directories: string[] }>(),
    'Load Config Failure': props<{ error: string }>(),
    'Update Config': props<{ directories: string[] }>(),
    'Update Config Success': props<{ directories: string[] }>(),
    'Update Config Failure': props<{ error: string }>(),
    Restart: emptyProps(),
    'Restart Success': props<{ directories: string[] }>(),
    'Restart Failure': props<{ error: string }>(),
  },
});
