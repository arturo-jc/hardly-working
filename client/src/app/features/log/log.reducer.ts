import { createFeature, createReducer, on } from '@ngrx/store';

import { LogActions } from './log.actions';
import type { LogRow } from './log.service';

export interface LogState {
  rows: LogRow[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  error: string | null;
}

const initialState: LogState = {
  rows: [],
  total: 0,
  page: 1,
  pageSize: 50,
  loading: false,
  error: null,
};

export const logFeature = createFeature({
  name: 'log',
  reducer: createReducer(
    initialState,
    on(LogActions.load, (s) => ({ ...s, loading: true, error: null })),
    on(LogActions.loadSuccess, (s, { response }) => ({
      ...s,
      loading: false,
      rows: response.rows,
      total: response.total,
      page: response.page,
      pageSize: response.pageSize,
    })),
    on(LogActions.loadFailure, (s, { error }) => ({ ...s, loading: false, error })),
  ),
});
