import { createActionGroup, props } from '@ngrx/store';

import type { EstimateRequest, EstimateResponse } from './estimate.service';

export const EstimateActions = createActionGroup({
  source: 'Estimate',
  events: {
    Compute: props<{ request: EstimateRequest }>(),
    'Compute Success': props<{ response: EstimateResponse }>(),
    'Compute Failure': props<{ error: string }>(),
  },
});
