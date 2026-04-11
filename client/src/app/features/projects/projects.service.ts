import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { API_BASE } from '../../api';

export type Project = {
  id: number;
  name: string;
  created_at: string;
  last_updated_at: string;
};

export type Directory = {
  id: number;
  path: string;
  created_at: string;
};

export type Repo = {
  id: number;
  path: string;
  created_at: string;
  sync_cursor: string | null;
  last_synced_at: string | null;
};

export type BrowserProfile = {
  id: number;
  name: string;
  path: string;
  created_at: string;
  sync_cursor: string | null;
  last_synced_at: string | null;
};

export type UrlMatchType = 'exact' | 'prefix' | 'contains' | 'regex' | 'domain';

export type UrlRule = {
  id: number;
  project_browser_profile_id: number;
  pattern: string;
  match_type: UrlMatchType;
  created_at: string;
};

export type ProjectBrowserProfile = {
  id: number; // project_browser_profiles.id
  browser_profile: BrowserProfile;
  url_rules: UrlRule[];
};

export type ProjectDetails = {
  project: Project;
  directories: Directory[];
  repos: Repo[];
  browser_profiles: ProjectBrowserProfile[];
};

export type LogKind = 'file_change' | 'website_visit' | 'commit';

export type LogRow = {
  id: number;
  kind: LogKind;
  time: string;
  // file_change
  changeType?: 'create' | 'modify' | 'delete';
  filename?: string;
  filepath?: string;
  directory?: string;
  directoryId?: number;
  // website_visit
  name?: string | null;
  url?: string;
  browserProfile?: string;
  browserProfileId?: number;
  // commit
  hash?: string;
  message?: string;
  description?: string;
  repo?: string;
  repoId?: number;
  // all
  extra?: Record<string, unknown>;
};

export type LogsResponse = {
  total: number;
  page: number;
  pageSize: number;
  rows: LogRow[];
};

export type LogFilters = {
  kind?: LogKind;
  start?: string;
  end?: string;
  page?: number;
  pageSize?: number;
};

@Injectable({ providedIn: 'root' })
export class ProjectsService {
  private http = inject(HttpClient);
  private base = `${API_BASE}/projects`;

  list(): Observable<{ projects: Project[] }> {
    return this.http.get<{ projects: Project[] }>(this.base);
  }

  create(name: string): Observable<{ project: Project }> {
    return this.http.post<{ project: Project }>(this.base, { name });
  }

  get(projectId: number): Observable<ProjectDetails> {
    return this.http.get<ProjectDetails>(`${this.base}/${projectId}`);
  }

  delete(projectId: number): Observable<{ deleted: number }> {
    return this.http.delete<{ deleted: number }>(`${this.base}/${projectId}`);
  }

  addDirectory(projectId: number, path: string): Observable<{ directory: Directory }> {
    return this.http.post<{ directory: Directory }>(`${this.base}/${projectId}/directories`, {
      path,
    });
  }

  removeDirectory(projectId: number, directoryId: number): Observable<{ deleted: number }> {
    return this.http.delete<{ deleted: number }>(
      `${this.base}/${projectId}/directories/${directoryId}`,
    );
  }

  addRepo(projectId: number, path: string): Observable<{ repo: Repo }> {
    return this.http.post<{ repo: Repo }>(`${this.base}/${projectId}/repos`, { path });
  }

  removeRepo(projectId: number, repoId: number): Observable<{ deleted: number }> {
    return this.http.delete<{ deleted: number }>(`${this.base}/${projectId}/repos/${repoId}`);
  }

  addBrowserProfile(
    projectId: number,
    name: string,
    path: string,
  ): Observable<ProjectBrowserProfile> {
    return this.http.post<ProjectBrowserProfile>(`${this.base}/${projectId}/browser-profiles`, {
      name,
      path,
    });
  }

  removeBrowserProfile(
    projectId: number,
    projectBrowserProfileId: number,
  ): Observable<{ deleted: number }> {
    return this.http.delete<{ deleted: number }>(
      `${this.base}/${projectId}/browser-profiles/${projectBrowserProfileId}`,
    );
  }

  addUrlRule(
    projectId: number,
    projectBrowserProfileId: number,
    pattern: string,
    match_type: UrlMatchType,
  ): Observable<{ url_rule: UrlRule }> {
    return this.http.post<{ url_rule: UrlRule }>(
      `${this.base}/${projectId}/browser-profiles/${projectBrowserProfileId}/url-rules`,
      { pattern, match_type },
    );
  }

  removeUrlRule(projectId: number, urlRuleId: number): Observable<{ deleted: number }> {
    return this.http.delete<{ deleted: number }>(
      `${this.base}/${projectId}/url-rules/${urlRuleId}`,
    );
  }

  logs(projectId: number, filters: LogFilters): Observable<LogsResponse> {
    let params = new HttpParams();
    if (filters.kind) params = params.set('kind', filters.kind);
    if (filters.start) params = params.set('start', filters.start);
    if (filters.end) params = params.set('end', filters.end);
    if (filters.page != null) params = params.set('page', String(filters.page));
    if (filters.pageSize != null) params = params.set('pageSize', String(filters.pageSize));
    return this.http.get<LogsResponse>(`${this.base}/${projectId}/logs`, { params });
  }

  deleteLogAttribution(
    projectId: number,
    id: number,
    kind: LogKind,
  ): Observable<{ deleted: number }> {
    const params = new HttpParams().set('kind', kind);
    return this.http.delete<{ deleted: number }>(`${this.base}/${projectId}/logs/${id}`, {
      params,
    });
  }
}
