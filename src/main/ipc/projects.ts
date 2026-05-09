import { readdir } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';

import { IPC } from '../../shared/ipc';
import type { EventAttributionRef } from '../../shared/types/event';
import type { EventFilters } from '../../shared/types/filters';
import {
  discoverBrowserProfiles,
  listBrowserProfiles,
} from '../services/browser-profile-discovery.service';
import { restartBrowserWatcher } from '../services/browser-watcher.service';
import {
  deleteEventAttributions,
  queryEvents,
} from '../services/event.service';
import { restartFileWatcher } from '../services/file-watcher.service';
import { restartGitWatcher } from '../services/git-watcher.service';
import * as projectQueries from '../services/project-query.service';
import {
  createProject,
  deleteProject,
  updateProject,
  type UpdateProjectPatch,
} from '../services/project-update.service';
import { registerIpc } from './registry';

function parsePathSuggestionQuery(
  query: string,
): { parentDir: string; partialSegment: string } | null {
  if (!query || !isAbsolute(query)) return null;

  if (query.endsWith('/')) {
    const trimmed = query.replace(/\/+$/, '');
    return {
      parentDir: trimmed === '' ? '/' : trimmed,
      partialSegment: '',
    };
  }

  return {
    parentDir: dirname(query),
    partialSegment: basename(query),
  };
}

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

registerIpc(IPC.PROJECTS_SUGGEST_PATHS, async (_event, query: string) => {
  const parsed = parsePathSuggestionQuery(query);
  if (!parsed) return { paths: [] };

  try {
    const partialSegmentLower = parsed.partialSegment.toLocaleLowerCase();
    const entries = await readdir(parsed.parentDir, { withFileTypes: true });
    const paths = entries
      .filter((entry) => entry.isDirectory())
      .filter((entry) => entry.name.toLocaleLowerCase().startsWith(partialSegmentLower))
      .map((entry) => join(parsed.parentDir, entry.name))
      .sort(
        (a, b) =>
          a.localeCompare(b, undefined, { sensitivity: 'base' }) ||
          a.localeCompare(b),
      );
    return { paths };
  } catch {
    return { paths: [] };
  }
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
