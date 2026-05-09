import { IPC } from '../../shared/ipc';
import type { EventAttributionRef } from '../../shared/types/event';
import type { EventFilters } from '../../shared/types/filters';
import type { UpdateProjectPatch } from '../../shared/types/project';
import {
  deleteEventAttributions,
  queryEvents,
} from '../../core/events/query';
import { suggestProjectPaths } from '../../core/projects/path-suggestions';
import * as projectQueries from '../../core/projects/query';
import {
  createProject,
  deleteProject,
  updateProject,
} from '../../core/projects/update';
import {
  discoverBrowserProfiles,
  listBrowserProfiles,
} from '../services/browser-profile-discovery.service';
import { restartBrowserWatcher } from '../services/browser-watcher.service';
import { restartFileWatcher } from '../services/file-watcher.service';
import { restartGitWatcher } from '../services/git-watcher.service';
import { registerIpc } from './registry';

// ── projects ──────────────────────────────────────────────────────────

registerIpc(IPC.PROJECTS_LIST, () => {
  return projectQueries.listProjects();
});

registerIpc(IPC.PROJECTS_CREATE, (_event, name: string) => {
  return createProject(name);
});

registerIpc(IPC.PROJECTS_GET, (_event, projectId: number) => {
  const details = projectQueries.getProjectDetails(projectId);
  if (!details) throw new Error('project not found');
  return details;
});

registerIpc(
  IPC.PROJECTS_UPDATE,
  async (_event, projectId: number, patch: UpdateProjectPatch) => {
    const result = updateProject(projectId, patch);

    if (result.directoriesChanged) await restartFileWatcher();
    if (result.reposChanged) await restartGitWatcher();
    if (result.browserProfilesChanged) await restartBrowserWatcher();

    const details = projectQueries.getProjectDetails(projectId);
    if (!details) throw new Error('project not found');
    return details;
  },
);

registerIpc(IPC.PROJECTS_DELETE, async (_event, projectId: number) => {
  const result = deleteProject(projectId);
  await restartFileWatcher();
  await restartGitWatcher();
  await restartBrowserWatcher();
  return result;
});

registerIpc(IPC.PROJECTS_SUGGEST_PATHS, (_event, query: string) => {
  return suggestProjectPaths(query);
});

// ── browser profiles ─────────────────────────────────────────────────

registerIpc(IPC.BROWSER_PROFILES_LIST, () => {
  return { browserProfiles: listBrowserProfiles() };
});

registerIpc(IPC.BROWSER_PROFILES_DISCOVER, () => {
  discoverBrowserProfiles();
  return { browserProfiles: listBrowserProfiles() };
});

// ── events ───────────────────────────────────────────────────────────

registerIpc(
  IPC.EVENTS_QUERY,
  (_event, projectId: number, filters: EventFilters) => {
    return queryEvents(projectId, filters);
  },
);

registerIpc(
  IPC.EVENTS_DELETE_ATTRIBUTIONS,
  (_event, projectId: number, items: EventAttributionRef[]) => {
    return deleteEventAttributions(projectId, items);
  },
);
