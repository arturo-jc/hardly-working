import { createFeature, createReducer, on } from '@ngrx/store';

import { LogsActions } from './project-logs.actions';
import type { EventsResponse } from '@shared/types/event';

export type LogsState = {
  logs: EventsResponse | null;
  fetchLoading: boolean;
  fetchError: string | null;
  deleteError: string | null;
};

const initialState: LogsState = {
  logs: null,
  fetchLoading: false,
  fetchError: null,
  deleteError: null,
};

export const logsFeature = createFeature({
  name: 'logs',
  reducer: createReducer(
    initialState,

    on(LogsActions.fetchLogsTriggered, (s): LogsState => ({
      ...s,
      fetchLoading: true,
      fetchError: null,
    })),
    on(LogsActions.fetchLogsSuccess, (s, { response }): LogsState => ({
      ...s,
      fetchLoading: false,
      logs: response,
    })),
    on(LogsActions.fetchLogsFailure, (s, { error }): LogsState => ({
      ...s,
      fetchLoading: false,
      fetchError: error,
    })),

    on(LogsActions.deleteLogAttributionsTriggered, (s): LogsState => ({
      ...s,
      deleteError: null,
    })),
    on(LogsActions.deleteLogAttributionsSuccess, (s, { items }): LogsState => {
      if (!s.logs) return s;
      const keys = new Set(items.map((i) => `${i.kind}:${i.id}`));
      return {
        ...s,
        logs: {
          ...s.logs,
          rows: s.logs.rows.filter((r) => !keys.has(`${r.kind}:${r.id}`)),
          total: Math.max(0, s.logs.total - items.length),
        },
      };
    }),
    on(LogsActions.deleteLogAttributionsFailure, (s, { error }): LogsState => ({
      ...s,
      deleteError: error,
    })),

    on(LogsActions.logsCleared, (): LogsState => initialState),
  ),
});
