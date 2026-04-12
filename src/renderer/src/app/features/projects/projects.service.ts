import { Injectable } from '@angular/core';
import { Observable, from } from 'rxjs';

// Re-export shared types so consumers import from the service (same as before).
export type {
  Project,
  Directory,
  Repo,
  BrowserProfile,
  UrlMatchType,
  UrlRule,
  ProjectBrowserProfile,
  ProjectDetails,
  LogKind,
  LogRow,
  LogsResponse,
  LogFilters,
} from '@shared/ipc';

import type {
  Project,
  Directory,
  Repo,
  ProjectBrowserProfile,
  ProjectDetails,
  UrlMatchType,
  UrlRule,
  LogKind,
  LogsResponse,
  LogFilters,
} from '@shared/ipc';

@Injectable({ providedIn: 'root' })
export class ProjectsService {
  list(): Observable<{ projects: Project[] }> {
    return from(window.api.projects.list());
  }

  create(name: string): Observable<{ project: Project }> {
    return from(window.api.projects.create(name));
  }

  get(projectId: number): Observable<ProjectDetails> {
    return from(window.api.projects.get(projectId));
  }

  delete(projectId: number): Observable<{ deleted: number }> {
    return from(window.api.projects.delete(projectId));
  }

  addDirectory(projectId: number, path: string): Observable<{ directory: Directory }> {
    return from(window.api.directories.add(projectId, path));
  }

  removeDirectory(projectId: number, directoryId: number): Observable<{ deleted: number }> {
    return from(window.api.directories.remove(projectId, directoryId));
  }

  addRepo(projectId: number, path: string): Observable<{ repo: Repo }> {
    return from(window.api.repos.add(projectId, path));
  }

  removeRepo(projectId: number, repoId: number): Observable<{ deleted: number }> {
    return from(window.api.repos.remove(projectId, repoId));
  }

  addBrowserProfile(
    projectId: number,
    name: string,
    path: string,
  ): Observable<ProjectBrowserProfile> {
    return from(window.api.browserProfiles.add(projectId, name, path));
  }

  removeBrowserProfile(
    projectId: number,
    projectBrowserProfileId: number,
  ): Observable<{ deleted: number }> {
    return from(window.api.browserProfiles.remove(projectId, projectBrowserProfileId));
  }

  addUrlRule(
    projectId: number,
    projectBrowserProfileId: number,
    pattern: string,
    match_type: UrlMatchType,
  ): Observable<{ url_rule: UrlRule }> {
    return from(window.api.urlRules.add(projectId, projectBrowserProfileId, pattern, match_type));
  }

  removeUrlRule(projectId: number, urlRuleId: number): Observable<{ deleted: number }> {
    return from(window.api.urlRules.remove(projectId, urlRuleId));
  }

  logs(projectId: number, filters: LogFilters): Observable<LogsResponse> {
    return from(window.api.logs.query(projectId, filters));
  }

  deleteLogAttribution(
    projectId: number,
    id: number,
    kind: LogKind,
  ): Observable<{ deleted: number }> {
    return from(window.api.logs.deleteAttribution(projectId, id, kind));
  }
}
