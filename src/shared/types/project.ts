export type Directory = {
  id: number;
  path: string;
  createdAt: string;
};

export type Repo = {
  id: number;
  path: string;
  createdAt: string;
  syncCursor: string | null;
  lastSyncedAt: string | null;
};

export type BrowserProfile = {
  id: number;
  name: string;
  path: string;
  createdAt: string;
  syncCursor: string | null;
  lastSyncedAt: string | null;
};

export type UrlMatchType = 'exact' | 'prefix' | 'contains' | 'regex' | 'domain';

export type UrlRule = {
  id: number;
  projectBrowserProfileId: number;
  pattern: string;
  matchType: UrlMatchType;
  createdAt: string;
};

export type UrlRuleInput = { pattern: string; matchType: UrlMatchType };

export type ProjectBrowserProfile = {
  id: number;
  browserProfile: BrowserProfile;
  urlRules: UrlRule[];
};

export type ProjectDetails = {
  id: number;
  name: string;
  createdAt: string;
  lastUpdatedAt: string;
  idleTimeoutSeconds: number;
  trailingDurationSeconds: number;
  hourlyRateCents: number | null;
  currencyCode: string;
  directories: Directory[];
  repos: Repo[];
  browserProfiles: ProjectBrowserProfile[];
};

// `Project` is the narrow, list-view shape — only the fields that sidebar and
// the projects list actually render. Derived via `Pick` so it stays in
// lockstep with `ProjectDetails`.
export type Project = Pick<ProjectDetails, 'id' | 'name' | 'lastUpdatedAt'>;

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
