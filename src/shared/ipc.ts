import type {
  ActivityTotalsByProjectResponse,
  DailyActivityTotalsResponse,
  LatestActivityPeriodResponse,
  ResolveActivityPeriodsOptions,
  ResolveActivityPeriodsResponse,
  TotalActivityDurationResponse,
} from "./types/activity-period";
import type {
  DayCount,
  EventAttributionRef,
  EventsResponse,
} from "./types/event";
import type { EventDayCountFilters, EventFilters } from "./types/filters";
import type {
  BrowserProfile,
  Project,
  ProjectDetails,
  ProjectPathSuggestionsResponse,
  UpdateProjectPatch,
} from "./types/project";

// ── IPC channel names ───────────────────────────────────────────────────

export const IPC = {
  PROJECTS_LIST: "projects:list",
  PROJECTS_CREATE: "projects:create",
  PROJECTS_GET: "projects:get",
  PROJECTS_UPDATE: "projects:update",
  PROJECTS_DELETE: "projects:delete",
  PROJECTS_SUGGEST_PATHS: "projects:suggest-paths",

  BROWSER_PROFILES_LIST: "browser-profiles:list",
  BROWSER_PROFILES_DISCOVER: "browser-profiles:discover",

  EVENTS_QUERY: "events:query",
  EVENTS_DAY_COUNTS: "events:day-counts",
  EVENTS_DELETE_ATTRIBUTIONS: "events:delete-attributions",

  SYSTEM_OPEN_PATH: "system:open-path",

  ACTIVITY_PERIODS_RESOLVE: "activity-periods:resolve",
  ACTIVITY_PERIODS_LATEST: "activity-periods:latest",
  ACTIVITY_PERIODS_TOTAL_DURATION: "activity-periods:total-duration",
  ACTIVITY_PERIODS_DAILY_TOTALS: "activity-periods:daily-totals",
  ACTIVITY_PERIODS_TOTALS_BY_PROJECT: "activity-periods:totals-by-project",
} as const;

// ── API type (exposed via preload) ──────────────────────────────────────

export type ElectronApi = {
  system: {
    openPath(path: string): Promise<void>;
  };
  projects: {
    list(): Promise<{ projects: Project[] }>;
    create(name: string): Promise<{ project: Project }>;
    get(projectId: number): Promise<ProjectDetails>;
    update(
      projectId: number,
      patch: UpdateProjectPatch,
    ): Promise<ProjectDetails>;
    delete(projectId: number): Promise<{ deleted: number }>;
    suggestPaths(query: string): Promise<ProjectPathSuggestionsResponse>;
  };
  browserProfiles: {
    list(): Promise<{ browserProfiles: BrowserProfile[] }>;
    discover(): Promise<{ browserProfiles: BrowserProfile[] }>;
  };
  events: {
    query(projectId: number, filters: EventFilters): Promise<EventsResponse>;
    dayCounts(
      projectId: number,
      filters: EventDayCountFilters,
    ): Promise<DayCount[]>;
    deleteAttributions(
      projectId: number,
      items: EventAttributionRef[],
    ): Promise<{ deleted: number }>;
  };
  activityPeriods: {
    resolve(
      projectId: number,
      start: string,
      end: string,
      options?: ResolveActivityPeriodsOptions,
    ): Promise<ResolveActivityPeriodsResponse>;
    latest(projectId: number): Promise<LatestActivityPeriodResponse>;
    totalDuration(
      projectId: number,
      start: string | null,
      end: string,
    ): Promise<TotalActivityDurationResponse>;
    dailyTotals(
      projectId: number,
      start: string,
      end: string,
    ): Promise<DailyActivityTotalsResponse>;
    totalsByProject(
      start: string | null,
      end: string,
    ): Promise<ActivityTotalsByProjectResponse>;
  };
};
