import { createFeature, createReducer, on } from '@ngrx/store';

import { LogsActions } from './logs.actions';
import type { EventsResponse } from '@shared/ipc';

export type LogsState = {
  logs: EventsResponse | null;
  loading: boolean;
  error: string | null;
};

const initialState: LogsState = {
  logs: null,
  loading: false,
  error: null,
};

export const logsFeature = createFeature({
  name: 'logs',
  reducer: createReducer(
    initialState,

    on(LogsActions.fetchLogsTriggered, (s) => ({ ...s, loading: true, error: null })),
    on(LogsActions.fetchLogsSuccess, (s, { response }) => ({
      ...s,
      loading: false,
      logs: response,
    })),
    on(LogsActions.fetchLogsFailure, (s, { error }) => ({ ...s, loading: false, error })),

    on(LogsActions.deleteLogAttributionsSuccess, (s, { items }) => {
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
    on(LogsActions.deleteLogAttributionsFailure, (s, { error }) => ({ ...s, error })),

    on(LogsActions.logsCleared, () => initialState),
  ),
});
