import type { EventRow } from "./event";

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
  events?: EventRow[];
};

export type ResolveActivityPeriodsResponse = {
  periods: ActivityPeriod[];
};

export type LatestActivityPeriodResponse = {
  period: ActivityPeriod | null;
};

export type ResolveActivityPeriodsOptions = {
  includeEvents?: boolean;
};

export type TotalActivityDurationResponse = {
  totalSeconds: number;
};

export type DailyActivityTotal = {
  day: string;
  totalSeconds: number;
};

export type DailyActivityTotalsResponse = {
  totals: DailyActivityTotal[];
};

export type ProjectActivityTotal = {
  projectId: number;
  name: string;
  totalSeconds: number;
  hourlyRateCents: number | null;
  currencyCode: string;
};

export type ActivityTotalsByProjectResponse = {
  totals: ProjectActivityTotal[];
};
