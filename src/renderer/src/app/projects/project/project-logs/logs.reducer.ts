import { createFeature, createReducer, on } from '@ngrx/store';

import { LogsActions } from './logs.actions';
import type { EventsResponse } from '@shared/ipc';

export type LogsState = {
  projectId: number | null;
  logs: EventsResponse | null;
  loading: boolean;
  error: string | null;
};

const initialState: LogsState = {
  projectId: null,
  logs: null,
  loading: false,
  error: null,
};

export const logsFeature = createFeature({
  name: 'logs',
  reducer: createReducer(
    initialState,

    on(LogsActions.fetchLogsTriggered, (s, { projectId }) => ({
      ...s,
      projectId,
      logs: s.projectId === projectId ? s.logs : null,
      loading: true,
      error: null,
    })),
    on(LogsActions.fetchLogsSuccess, (s, { projectId, response }) => {
      if (s.projectId !== projectId) return s;
      return { ...s, loading: false, logs: response };
    }),
    on(LogsActions.fetchLogsFailure, (s, { projectId, error }) => {
      if (s.projectId !== projectId) return s;
      return { ...s, loading: false, error };
    }),

    on(LogsActions.deleteLogAttributionsSuccess, (s, { projectId, items }) => {
      if (s.projectId !== projectId || !s.logs) return s;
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
    on(LogsActions.deleteLogAttributionsFailure, (s, { projectId, error }) => {
      if (s.projectId !== projectId) return s;
      return { ...s, error };
    }),

    on(LogsActions.logsCleared, () => initialState),
  ),
});
