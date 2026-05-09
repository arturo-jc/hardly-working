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
