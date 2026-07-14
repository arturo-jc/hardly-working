import { IPC } from '../../shared/ipc';
import type { UpdateProjectPatch } from '../../shared/types/project';
import { restartBrowserWatcher } from '../../core/ingest/browser/watcher';
import { restartFileWatcher } from '../../core/ingest/file-watcher';
import { restartGitWatcher } from '../../core/ingest/git/watcher';
import { suggestProjectPaths } from '../../core/projects/path-suggestions';
import * as projectQueries from '../../core/projects/query';
import {
  createProject,
  deleteProject,
  updateProject,
} from '../../core/projects/update';
import { registerIpc } from './registry';

registerIpc(
  IPC.PROJECTS_LIST,
  () => projectQueries.listProjects(),
  { diagnosticsHttp: true },
);

registerIpc(
  IPC.PROJECTS_CREATE,
  (_event, name: string) => createProject(name),
  { diagnosticsHttp: true },
);

registerIpc(
  IPC.PROJECTS_GET,
  (_event, projectId: number) => {
    const details = projectQueries.getProjectDetails(projectId);
    if (!details) throw new Error('project not found');
    return details;
  },
  { diagnosticsHttp: true },
);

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
  { diagnosticsHttp: true },
);

registerIpc(
  IPC.PROJECTS_DELETE,
  async (_event, projectId: number) => {
    const result = deleteProject(projectId);
    await restartFileWatcher();
    await restartGitWatcher();
    await restartBrowserWatcher();
    return result;
  },
  { diagnosticsHttp: true },
);

registerIpc(
  IPC.PROJECTS_SUGGEST_PATHS,
  (_event, query: string) => suggestProjectPaths(query),
  { diagnosticsHttp: true },
);
