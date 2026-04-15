import { contextBridge, ipcRenderer } from 'electron';
import type { ElectronApi } from '../shared/ipc';
import { IPC } from '../shared/ipc';

const api: ElectronApi = {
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
  logs: {
    query: (projectId, filters) =>
      ipcRenderer.invoke(IPC.LOGS_QUERY, projectId, filters),
    deleteAttribution: (projectId, id, kind) =>
      ipcRenderer.invoke(IPC.LOGS_DELETE_ATTRIBUTION, projectId, id, kind),
  },
};

contextBridge.exposeInMainWorld('api', api);
