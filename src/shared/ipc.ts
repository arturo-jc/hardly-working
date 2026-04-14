// ── Domain types ────────────────────────────────────────────────────────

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
  id: number;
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
  changeType?: 'create' | 'modify' | 'delete';
  filename?: string;
  filepath?: string;
  directory?: string;
  directoryId?: number;
  name?: string | null;
  url?: string;
  browserProfile?: string;
  browserProfileId?: number;
  hash?: string;
  message?: string;
  description?: string;
  repo?: string;
  repoId?: number;
  extra?: Record<string, unknown>;
};

export type LogsResponse = {
  total: number;
  page: number;
  pageSize: number;
  rows: LogRow[];
};

export type LogFilters = {
  kinds?: LogKind[];
  start?: string;
  end?: string;
  page?: number;
  pageSize?: number;
};

// ── IPC channel names ───────────────────────────────────────────────────

export const IPC = {
  PROJECTS_LIST: 'projects:list',
  PROJECTS_CREATE: 'projects:create',
  PROJECTS_GET: 'projects:get',
  PROJECTS_DELETE: 'projects:delete',

  DIRECTORIES_ADD: 'directories:add',
  DIRECTORIES_REMOVE: 'directories:remove',

  REPOS_ADD: 'repos:add',
  REPOS_REMOVE: 'repos:remove',

  BROWSER_PROFILES_ADD: 'browser-profiles:add',
  BROWSER_PROFILES_REMOVE: 'browser-profiles:remove',

  URL_RULES_ADD: 'url-rules:add',
  URL_RULES_REMOVE: 'url-rules:remove',

  LOGS_QUERY: 'logs:query',
  LOGS_DELETE_ATTRIBUTION: 'logs:delete-attribution',
} as const;

// ── API type (exposed via preload) ──────────────────────────────────────

export type ElectronApi = {
  projects: {
    list(): Promise<{ projects: Project[] }>;
    create(name: string): Promise<{ project: Project }>;
    get(projectId: number): Promise<ProjectDetails>;
    delete(projectId: number): Promise<{ deleted: number }>;
  };
  directories: {
    add(projectId: number, path: string): Promise<{ directory: Directory }>;
    remove(projectId: number, directoryId: number): Promise<{ deleted: number }>;
  };
  repos: {
    add(projectId: number, path: string): Promise<{ repo: Repo }>;
    remove(projectId: number, repoId: number): Promise<{ deleted: number }>;
  };
  browserProfiles: {
    add(projectId: number, name: string, path: string): Promise<ProjectBrowserProfile>;
    remove(projectId: number, projectBrowserProfileId: number): Promise<{ deleted: number }>;
  };
  urlRules: {
    add(
      projectId: number,
      projectBrowserProfileId: number,
      pattern: string,
      matchType: UrlMatchType,
    ): Promise<{ url_rule: UrlRule }>;
    remove(projectId: number, urlRuleId: number): Promise<{ deleted: number }>;
  };
  logs: {
    query(projectId: number, filters: LogFilters): Promise<LogsResponse>;
    deleteAttribution(projectId: number, id: number, kind: LogKind): Promise<{ deleted: number }>;
  };
};
