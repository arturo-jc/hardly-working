import { IPC } from '../../shared/ipc';
import {
  resolveActivityPeriods,
  resolveTotalDuration,
} from '../../core/events/activity-periods';
import { registerIpc } from './registry';

registerIpc(
  IPC.ACTIVITY_PERIODS_RESOLVE,
  (_event, projectId: number, start: string, end: string) => {
    return resolveActivityPeriods(projectId, start, end);
  },
);

registerIpc(
  IPC.ACTIVITY_PERIODS_TOTAL_DURATION,
  (_event, projectId: number, start: string | null, end: string) => {
    return resolveTotalDuration(projectId, start, end);
  },
);
