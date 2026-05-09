import type { EventKind, FileChangeType } from './event';
import type { UrlRuleInput } from './project';

export type FilePathFilter = {
  include?: string[];
  exclude?: string[];
};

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

export type EventDayCountFilters = Pick<EventFilters, 'kinds' | 'start' | 'end'>;
