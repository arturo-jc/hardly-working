import { IPC } from "../../shared/ipc";
import {
  resolveTotalDuration,
  resolveDailyTotals,
  resolveTotalsByProject,
} from "../../core/events/activity-totals";
import {
  resolveActivityPeriods,
  resolveLatestActivityPeriod,
} from "../../core/events/activity-periods";
import { registerIpc } from "./registry";
import type { ResolveActivityPeriodsOptions } from "../../shared/types/activity-period";

registerIpc(
  IPC.ACTIVITY_PERIODS_RESOLVE,
  (
    _event,
    projectId: number,
    start: string,
    end: string,
    options?: ResolveActivityPeriodsOptions,
  ) => {
    return resolveActivityPeriods(projectId, start, end, options);
  },
  { diagnosticsHttp: true },
);

registerIpc(IPC.ACTIVITY_PERIODS_LATEST, (_event, projectId: number) =>
  resolveLatestActivityPeriod(projectId),
  { diagnosticsHttp: true },
);

registerIpc(
  IPC.ACTIVITY_PERIODS_TOTAL_DURATION,
  (_event, projectId: number, start: string | null, end: string) => {
    return resolveTotalDuration(projectId, start, end);
  },
  { diagnosticsHttp: true },
);

registerIpc(
  IPC.ACTIVITY_PERIODS_DAILY_TOTALS,
  (_event, projectId: number, start: string, end: string) => {
    return resolveDailyTotals(projectId, start, end);
  },
  { diagnosticsHttp: true },
);

registerIpc(
  IPC.ACTIVITY_PERIODS_TOTALS_BY_PROJECT,
  (_event, start: string | null, end: string) => {
    return resolveTotalsByProject(start, end);
  },
  { diagnosticsHttp: true },
);
