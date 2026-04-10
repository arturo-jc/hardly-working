import { createActionGroup, props } from '@ngrx/store';

export const GitHistoryActions = createActionGroup({
  source: 'GitHistory',
  events: {
    Import: props<{ repos: string[]; start?: string; end?: string }>(),
    'Import Success': props<{ results: { repo: string; imported: number }[] }>(),
    'Import Failure': props<{ error: string }>(),
  },
});
