import { ipcMain } from 'electron';

import { IPC } from '../../shared/ipc';
import { resolveActivityPeriods } from '../services/activity-period.service';

ipcMain.handle(
  IPC.ACTIVITY_PERIODS_RESOLVE,
  (_event, projectId: number, start: string, end: string) => {
    return resolveActivityPeriods(projectId, start, end);
  },
);
