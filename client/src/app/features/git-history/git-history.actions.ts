import { createActionGroup, emptyProps, props } from '@ngrx/store';

export const GitHistoryActions = createActionGroup({
  source: 'GitHistory',
  events: {
    'Load Config': emptyProps(),
    'Load Config Success': props<{ repos: string[] }>(),
    'Load Config Failure': props<{ error: string }>(),
    'Update Config': props<{ repos: string[] }>(),
    'Update Config Success': props<{ repos: string[] }>(),
    'Update Config Failure': props<{ error: string }>(),
    Import: props<{ repos: string[]; start?: string; end?: string }>(),
    'Import Success': props<{ results: { repo: string; imported: number }[] }>(),
    'Import Failure': props<{ error: string }>(),
  },
});
