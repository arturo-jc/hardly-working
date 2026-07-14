import { contextBridge, ipcRenderer } from "electron";
import type { ElectronApi } from "../shared/ipc";
import { IPC } from "../shared/ipc";

const api: ElectronApi = {
  system: {
    openPath: (path) => ipcRenderer.invoke(IPC.SYSTEM_OPEN_PATH, path),
  },
  projects: {
    list: () => ipcRenderer.invoke(IPC.PROJECTS_LIST),
    create: (name) => ipcRenderer.invoke(IPC.PROJECTS_CREATE, name),
    get: (id) => ipcRenderer.invoke(IPC.PROJECTS_GET, id),
    update: (id, patch) => ipcRenderer.invoke(IPC.PROJECTS_UPDATE, id, patch),
    delete: (id) => ipcRenderer.invoke(IPC.PROJECTS_DELETE, id),
    suggestPaths: (query) =>
      ipcRenderer.invoke(IPC.PROJECTS_SUGGEST_PATHS, query),
  },
  browserProfiles: {
    list: () => ipcRenderer.invoke(IPC.BROWSER_PROFILES_LIST),
    discover: () => ipcRenderer.invoke(IPC.BROWSER_PROFILES_DISCOVER),
  },
  events: {
    query: (projectId, filters) =>
      ipcRenderer.invoke(IPC.EVENTS_QUERY, projectId, filters),
    dayCounts: (projectId, filters) =>
      ipcRenderer.invoke(IPC.EVENTS_DAY_COUNTS, projectId, filters),
    deleteAttributions: (projectId, items) =>
      ipcRenderer.invoke(IPC.EVENTS_DELETE_ATTRIBUTIONS, projectId, items),
  },
  activityPeriods: {
    resolve: (projectId, start, end, options) =>
      ipcRenderer.invoke(
        IPC.ACTIVITY_PERIODS_RESOLVE,
        projectId,
        start,
        end,
        options,
      ),
    latest: (projectId) =>
      ipcRenderer.invoke(IPC.ACTIVITY_PERIODS_LATEST, projectId),
    totalDuration: (projectId, start, end) =>
      ipcRenderer.invoke(
        IPC.ACTIVITY_PERIODS_TOTAL_DURATION,
        projectId,
        start,
        end,
      ),
    dailyTotals: (projectId, start, end) =>
      ipcRenderer.invoke(
        IPC.ACTIVITY_PERIODS_DAILY_TOTALS,
        projectId,
        start,
        end,
      ),
    totalsByProject: (start, end) =>
      ipcRenderer.invoke(IPC.ACTIVITY_PERIODS_TOTALS_BY_PROJECT, start, end),
  },
};

contextBridge.exposeInMainWorld("api", api);
