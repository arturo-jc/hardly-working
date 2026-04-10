import { createFeature, createReducer, on } from '@ngrx/store';

import { EstimateActions } from './estimate.actions';
import type { EstimateResponse } from './estimate.service';

export interface EstimateState {
  loading: boolean;
  error: string | null;
  result: EstimateResponse | null;
}

const initialState: EstimateState = {
  loading: false,
  error: null,
  result: null,
};

export const estimateFeature = createFeature({
  name: 'estimate',
  reducer: createReducer(
    initialState,
    on(EstimateActions.compute, (s) => ({ ...s, loading: true, error: null })),
    on(EstimateActions.computeSuccess, (s, { response }) => ({
      ...s,
      loading: false,
      result: response,
    })),
    on(EstimateActions.computeFailure, (s, { error }) => ({ ...s, loading: false, error })),
  ),
});
