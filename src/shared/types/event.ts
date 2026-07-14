export const EVENT_KINDS = ['file_change', 'website_visit', 'commit'] as const;

export type EventKind = (typeof EVENT_KINDS)[number];

export function isEventKind(value: unknown): value is EventKind {
  return EVENT_KINDS.some((kind) => kind === value);
}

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
