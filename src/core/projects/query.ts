import { desc, eq, inArray } from 'drizzle-orm';

import { db } from '../db/client';
import {
  browserProfiles,
  directories,
  projectBrowserProfiles,
  projectDirectories,
  projectRepos,
  projects,
  repos,
  urlRules,
} from '../db/schema';
import {
  type Project,
  type ProjectBrowserProfile,
  type ProjectDetails,
} from '../../shared/types/project';

export function assertProjectExists(projectId: number): void {
  const project = db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!project) throw new Error('project not found');
}

export function listProjects(): { projects: Project[] } {
  const rows = db
    .select({
      id: projects.id,
      name: projects.name,
      lastUpdatedAt: projects.lastUpdatedAt,
    })
    .from(projects)
    .orderBy(desc(projects.lastUpdatedAt))
    .all();
  return { projects: rows satisfies Project[] };
}

export function getProjectDetails(projectId: number): ProjectDetails | null {
  const project = db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!project) return null;

  const dirs = db
    .select({
      id: directories.id,
      path: directories.path,
      createdAt: directories.createdAt,
    })
    .from(directories)
    .innerJoin(
      projectDirectories,
      eq(projectDirectories.directoryId, directories.id),
    )
    .where(eq(projectDirectories.projectId, projectId))
    .orderBy(directories.path)
    .all();

  const repoRows = db
    .select({
      id: repos.id,
      path: repos.path,
      createdAt: repos.createdAt,
      syncCursor: repos.syncCursor,
      lastSyncedAt: repos.lastSyncedAt,
    })
    .from(repos)
    .innerJoin(projectRepos, eq(projectRepos.repoId, repos.id))
    .where(eq(projectRepos.projectId, projectId))
    .orderBy(repos.path)
    .all();

  const profilesRaw = db
    .select({
      pbpId: projectBrowserProfiles.id,
      browserProfile: {
        id: browserProfiles.id,
        name: browserProfiles.name,
        path: browserProfiles.path,
        createdAt: browserProfiles.createdAt,
        syncCursor: browserProfiles.syncCursor,
        lastSyncedAt: browserProfiles.lastSyncedAt,
      },
    })
    .from(projectBrowserProfiles)
    .innerJoin(
      browserProfiles,
      eq(browserProfiles.id, projectBrowserProfiles.browserProfileId),
    )
    .where(eq(projectBrowserProfiles.projectId, projectId))
    .orderBy(browserProfiles.name)
    .all();

  const rulesByPbp = new Map<number, ProjectBrowserProfile['urlRules']>();
  if (profilesRaw.length > 0) {
    const pbpIds = profilesRaw.map((p) => p.pbpId);
    const rules = db
      .select()
      .from(urlRules)
      .where(inArray(urlRules.projectBrowserProfileId, pbpIds))
      .orderBy(urlRules.createdAt)
      .all();
    for (const r of rules) {
      const list = rulesByPbp.get(r.projectBrowserProfileId) ?? [];
      list.push(r);
      rulesByPbp.set(r.projectBrowserProfileId, list);
    }
  }

  const browserProfilesOut: ProjectBrowserProfile[] = profilesRaw.map((p) => ({
    id: p.pbpId,
    browserProfile: p.browserProfile,
    urlRules: rulesByPbp.get(p.pbpId) ?? [],
  }));

  return {
    id: project.id,
    name: project.name,
    createdAt: project.createdAt,
    lastUpdatedAt: project.lastUpdatedAt,
    idleTimeoutSeconds: project.idleTimeoutSeconds,
    trailingDurationSeconds: project.trailingDurationSeconds,
    hourlyRateCents: project.hourlyRateCents,
    currencyCode: project.currencyCode,
    directories: dirs,
    repos: repoRows,
    browserProfiles: browserProfilesOut,
  };
}
