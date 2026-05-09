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

export type EventAttributionRef = { id: number; kind: EventKind };

export type DayCount = {
  day: string;
  kind: EventKind;
  count: number;
};
