import { contextBridge, ipcRenderer } from 'electron';
import type { ElectronApi } from '../shared/ipc';
import { IPC } from '../shared/ipc';

const api: ElectronApi = {
  projects: {
    list: () => ipcRenderer.invoke(IPC.PROJECTS_LIST),
    create: (name) => ipcRenderer.invoke(IPC.PROJECTS_CREATE, name),
    get: (id) => ipcRenderer.invoke(IPC.PROJECTS_GET, id),
    delete: (id) => ipcRenderer.invoke(IPC.PROJECTS_DELETE, id),
  },
  directories: {
    add: (projectId, path) =>
      ipcRenderer.invoke(IPC.DIRECTORIES_ADD, projectId, path),
    remove: (projectId, directoryId) =>
      ipcRenderer.invoke(IPC.DIRECTORIES_REMOVE, projectId, directoryId),
  },
  repos: {
    add: (projectId, path) =>
      ipcRenderer.invoke(IPC.REPOS_ADD, projectId, path),
    remove: (projectId, repoId) =>
      ipcRenderer.invoke(IPC.REPOS_REMOVE, projectId, repoId),
  },
  browserProfiles: {
    add: (projectId, name, path) =>
      ipcRenderer.invoke(IPC.BROWSER_PROFILES_ADD, projectId, name, path),
    remove: (projectId, pbpId) =>
      ipcRenderer.invoke(IPC.BROWSER_PROFILES_REMOVE, projectId, pbpId),
  },
  urlRules: {
    add: (projectId, pbpId, pattern, matchType) =>
      ipcRenderer.invoke(IPC.URL_RULES_ADD, projectId, pbpId, pattern, matchType),
    remove: (projectId, ruleId) =>
      ipcRenderer.invoke(IPC.URL_RULES_REMOVE, projectId, ruleId),
  },
  logs: {
    query: (projectId, filters) =>
      ipcRenderer.invoke(IPC.LOGS_QUERY, projectId, filters),
    deleteAttribution: (projectId, id, kind) =>
      ipcRenderer.invoke(IPC.LOGS_DELETE_ATTRIBUTION, projectId, id, kind),
  },
};

contextBridge.exposeInMainWorld('api', api);
