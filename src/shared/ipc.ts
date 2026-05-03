// ── Domain types ────────────────────────────────────────────────────────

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
  id: number;
  name: string;
  created_at: string;
  last_updated_at: string;
  idle_timeout_seconds: number;
  trailing_duration_seconds: number;
  hourlyRateCents: number | null;
  currencyCode: string;
  directories: Directory[];
  repos: Repo[];
  browser_profiles: ProjectBrowserProfile[];
};

// `Project` is the narrow, list-view shape — only the fields that sidebar and
// the projects list actually render. Derived via `Pick` so it stays in
// lockstep with `ProjectDetails`. Anything else (timeouts, created_at,
// directories, repos, browser_profiles) should be read from `projectFeature`
// for the currently-loaded project.
export type Project = Pick<ProjectDetails, 'id' | 'name' | 'last_updated_at'>;

export type EventKind = 'file_change' | 'website_visit' | 'commit';

export type FileChangeType = 'create' | 'modify' | 'delete';

export type EventRow = {
  id: number;
  kind: EventKind;
  time: string;
  changeType?: FileChangeType;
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

export type EventsResponse = {
  total: number;
  page: number;
  pageSize: number;
  rows: EventRow[];
};

export type FilePathFilter = {
  include?: string[];
  exclude?: string[];
};

export type UrlRuleInput = { pattern: string; match_type: UrlMatchType };

export type EventFilters = {
  kinds?: EventKind[];
  changeTypes?: FileChangeType[];
  directoryIds?: number[];
  repoIds?: number[];
  browserProfileIds?: number[];
  filePath?: FilePathFilter;
  urlRules?: UrlRuleInput[];
  start?: string;
  end?: string;
  page?: number;
  pageSize?: number;
};

// ── Activity periods ────────────────────────────────────────────────────

export type ActivityPeriod = {
  start: string;
  end: string;
  durationSeconds: number;
  counts: {
    file_change: number;
    website_visit: number;
    commit: number;
  };
  truncatedLeft: boolean;
  truncatedRight: boolean;
};

export type ResolveActivityPeriodsResponse = {
  periods: ActivityPeriod[];
};

export type TotalActivityDurationResponse = {
  totalSeconds: number;
};

// ── Update payload ──────────────────────────────────────────────────────

export type ProjectBrowserProfileInput = {
  browserProfileId: number;
  rules: UrlRuleInput[];
};
export type UpdateProjectPatch = {
  name?: string;
  paths?: string[];
  browserProfiles?: ProjectBrowserProfileInput[];
  idleTimeoutSeconds?: number;
  trailingDurationSeconds?: number;
  hourlyRateCents?: number | null;
};
export type ProjectPathSuggestionsResponse = {
  paths: string[];
};

// ── IPC channel names ───────────────────────────────────────────────────

export const IPC = {
  PROJECTS_LIST: 'projects:list',
  PROJECTS_CREATE: 'projects:create',
  PROJECTS_GET: 'projects:get',
  PROJECTS_UPDATE: 'projects:update',
  PROJECTS_DELETE: 'projects:delete',
  PROJECTS_SUGGEST_PATHS: 'projects:suggest-paths',

  BROWSER_PROFILES_LIST: 'browser-profiles:list',
  BROWSER_PROFILES_DISCOVER: 'browser-profiles:discover',

  EVENTS_QUERY: 'events:query',
  EVENTS_DELETE_ATTRIBUTIONS: 'events:delete-attributions',

  ACTIVITY_PERIODS_RESOLVE: 'activity-periods:resolve',
  ACTIVITY_PERIODS_TOTAL_DURATION: 'activity-periods:total-duration',
} as const;

export type EventAttributionRef = { id: number; kind: EventKind };

// ── API type (exposed via preload) ──────────────────────────────────────

export type ElectronApi = {
  projects: {
    list(): Promise<{ projects: Project[] }>;
    create(name: string): Promise<{ project: Project }>;
    get(projectId: number): Promise<ProjectDetails>;
    update(projectId: number, patch: UpdateProjectPatch): Promise<ProjectDetails>;
    delete(projectId: number): Promise<{ deleted: number }>;
    suggestPaths(query: string): Promise<ProjectPathSuggestionsResponse>;
  };
  browserProfiles: {
    list(): Promise<{ browser_profiles: BrowserProfile[] }>;
    discover(): Promise<{ browser_profiles: BrowserProfile[] }>;
  };
  events: {
    query(projectId: number, filters: EventFilters): Promise<EventsResponse>;
    deleteAttributions(projectId: number, items: EventAttributionRef[]): Promise<{ deleted: number }>;
  };
  activityPeriods: {
    resolve(projectId: number, start: string, end: string): Promise<ResolveActivityPeriodsResponse>;
    totalDuration(
      projectId: number,
      start: string | null,
      end: string,
    ): Promise<TotalActivityDurationResponse>;
  };
};
