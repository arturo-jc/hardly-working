import { ipcMain } from 'electron';

import { db } from '../db';
import { IPC } from '../../shared/ipc';
import { resolveActivityPeriods } from '../services/activity-period.service';

ipcMain.handle(
  IPC.ACTIVITY_PERIODS_RESOLVE,
  (_event, projectId: number, start: string, end: string) => {
    return resolveActivityPeriods(projectId, start, end);
  },
);

ipcMain.handle(
  IPC.ACTIVITY_PERIODS_TOTAL_DURATION,
  (_event, projectId: number, start: string | null, end: string) => {
    let resolvedStart = start;
    if (resolvedStart === null) {
      const row = db
        .prepare<[number], { created_at: string }>(
          `SELECT strftime('%Y-%m-%dT%H:%M:%fZ', created_at) AS created_at
             FROM projects WHERE id = ?`,
        )
        .get(projectId);
      if (!row) throw new Error('project not found');
      resolvedStart = row.created_at;
    }
    const { periods } = resolveActivityPeriods(projectId, resolvedStart, end);
    const totalSeconds = periods.reduce((acc, p) => acc + p.durationSeconds, 0);
    return { totalSeconds };
  },
);
